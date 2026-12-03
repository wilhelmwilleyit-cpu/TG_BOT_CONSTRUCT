from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timedelta
import secrets

from app.database import get_db
from app.models import (
    User, Bot, Block, BlockElement, Plan, Subscription,
    PromoCode, PromoCodeUsage, Referral
)
from app.subscription import require_admin
from app.bot_runner import bot_manager

router = APIRouter(prefix="/admin", tags=["admin"])


# ================== МОДЕЛИ ЗАПРОСОВ ==================

class SubscriptionGrant(BaseModel):
    user_id: int
    plan_id: int
    days: Optional[int] = 30  # None = бессрочно
    reason: Optional[str] = "manual"


class PromoCodeCreate(BaseModel):
    code: Optional[str] = None
    discount_type: str = "free_days"
    discount_value: int = 30
    plan_id: Optional[int] = None
    max_uses: int = 1
    valid_days: Optional[int] = 30


# ================== СТАТИСТИКА ==================

@router.get("/stats")
def get_stats(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Общая статистика платформы"""
    total_users = db.query(func.count(User.id)).scalar() or 0
    total_bots = db.query(func.count(Bot.id)).scalar() or 0
    active_bots = db.query(func.count(Bot.id)).filter(Bot.is_running == True).scalar() or 0
    total_blocks = db.query(func.count(Block.id)).scalar() or 0
    total_elements = db.query(func.count(BlockElement.id)).scalar() or 0
    
    # Подписки
    active_subscriptions = db.query(func.count(Subscription.id)).filter(
        Subscription.status == "active"
    ).scalar() or 0
    
    paid_subscriptions = db.query(func.count(Subscription.id)).filter(
        Subscription.status == "active",
        Subscription.plan_id != db.query(Plan.id).filter(Plan.slug == "start").first().id
    ).scalar() or 0
    
    return {
        "users": {
            "total": total_users,
        },
        "bots": {
            "total": total_bots,
            "active": active_bots,
        },
        "content": {
            "blocks": total_blocks,
            "elements": total_elements,
        },
        "subscriptions": {
            "active": active_subscriptions,
            "paid": paid_subscriptions,
        },
    }


# ================== ПОЛЬЗОВАТЕЛИ ==================

@router.get("/users")
def get_users(
    skip: int = 0,
    limit: int = 50,
    search: str = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Список пользователей с их подписками"""
    query = db.query(User)
    
    if search:
        query = query.filter(User.email.contains(search))
    
    users = query.order_by(User.created_at.desc()).offset(skip).limit(limit).all()
    
    result = []
    for user in users:
        # Текущая подписка
        subscription = db.query(Subscription).filter(
            Subscription.user_id == user.id,
            Subscription.status == "active",
        ).order_by(Subscription.created_at.desc()).first()
        
        # Количество ботов
        bots_count = db.query(func.count(Bot.id)).filter(Bot.owner_id == user.id).scalar()
        
        result.append({
            "id": user.id,
            "email": user.email,
            "is_admin": user.is_admin,
            "referral_code": user.referral_code,
            "created_at": user.created_at,
            "bots_count": bots_count,
            "subscription": {
                "id": subscription.id if subscription else None,
                "plan_name": subscription.plan.name if subscription else None,
                "status": subscription.status if subscription else None,
                "expires_at": subscription.expires_at if subscription else None,
            } if subscription else None,
        })
    
    return result


@router.post("/users/grant-subscription")
def grant_subscription(
    data: SubscriptionGrant,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Вручную назначить подписку пользователю"""
    user = db.query(User).filter(User.id == data.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    
    plan = db.query(Plan).filter(Plan.id == data.plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Тариф не найден")
    
    # Деактивируем старые подписки
    old_subs = db.query(Subscription).filter(
        Subscription.user_id == data.user_id,
        Subscription.status == "active"
    ).all()
    for sub in old_subs:
        sub.status = "cancelled"
    
    # Создаём новую подписку
    expires_at = None
    if data.days:
        expires_at = datetime.utcnow() + timedelta(days=data.days)
    
    new_sub = Subscription(
        user_id=data.user_id,
        plan_id=data.plan_id,
        status="active",
        expires_at=expires_at,
        granted_by=admin.id,
        grant_reason=data.reason,
    )
    db.add(new_sub)
    db.commit()
    db.refresh(new_sub)
    
    return {
        "message": f"Подписка '{plan.name}' назначена пользователю {user.email}",
        "subscription": {
            "id": new_sub.id,
            "expires_at": new_sub.expires_at,
        }
    }


@router.delete("/users/{user_id}/subscription")
def cancel_subscription(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Отменить подписку пользователя (вернуть на бесплатный тариф)"""
    old_subs = db.query(Subscription).filter(
        Subscription.user_id == user_id,
        Subscription.status == "active"
    ).all()
    for sub in old_subs:
        sub.status = "cancelled"
    
    # Назначаем бесплатный тариф
    free_plan = db.query(Plan).filter(Plan.slug == "start").first()
    if free_plan:
        new_sub = Subscription(
            user_id=user_id,
            plan_id=free_plan.id,
            status="active",
            expires_at=None,
            granted_by=admin.id,
            grant_reason="admin_cancel",
        )
        db.add(new_sub)
    
    db.commit()
    return {"message": "Подписка отменена, назначен бесплатный тариф"}


@router.put("/users/{user_id}/toggle-admin")
def toggle_admin(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Выдать/забрать права админа"""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    
    user.is_admin = not user.is_admin
    db.commit()
    
    return {
        "message": f"Права {'выданы' if user.is_admin else 'забраны'}",
        "is_admin": user.is_admin,
    }


# ================== БОТЫ ==================

@router.get("/bots")
def get_all_bots(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Все боты на платформе"""
    bots = db.query(Bot).order_by(Bot.created_at.desc()).all()
    
    result = []
    for bot in bots:
        owner = db.query(User).filter(User.id == bot.owner_id).first()
        result.append({
            "id": bot.id,
            "name": bot.name,
            "is_running": bot.is_running,
            "owner_email": owner.email if owner else "unknown",
            "owner_id": bot.owner_id,
            "created_at": bot.created_at,
        })
    
    return result
@router.get("/bots/{bot_id}/admin-access")
def admin_access_to_bot(
    bot_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Получить доступ к боту для админа (техподдержка)"""
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    owner = db.query(User).filter(User.id == bot.owner_id).first()
    
    return {
        "bot": bot,
        "owner": {
            "id": owner.id,
            "email": owner.email,
        } if owner else None,
        "access_granted": True,
        "admin_id": admin.id,
    }

@router.post("/bots/{bot_id}/stop")
async def stop_bot_admin(
    bot_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Остановить бота (для админа)"""
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    await bot_manager.stop_bot(bot_id)
    bot.is_running = False
    db.commit()
    
    return {"message": f"Бот '{bot.name}' остановлен"}

@router.post("/bots/stop-all")
async def stop_all_bots(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Остановить всех ботов"""
    count = 0
    for bot_id in list(bot_manager.active_bots.keys()):
        await bot_manager.stop_bot(bot_id)
        count += 1
    
    db.query(Bot).filter(Bot.is_running == True).update({"is_running": False})
    db.commit()
    
    return {"message": f"Остановлено ботов: {count}"}


# ================== ПРОМОКОДЫ ==================

@router.get("/promo-codes")
def get_promo_codes(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Список промокодов"""
    promos = db.query(PromoCode).order_by(PromoCode.created_at.desc()).all()
    
    result = []
    for promo in promos:
        result.append({
            "id": promo.id,
            "code": promo.code,
            "discount_type": promo.discount_type,
            "discount_value": promo.discount_value,
            "max_uses": promo.max_uses,
            "current_uses": promo.current_uses,
            "valid_until": promo.valid_until,
            "is_active": promo.is_active,
            "created_at": promo.created_at,
        })
    
    return result


@router.post("/promo-codes")
def create_promo_code(
    data: PromoCodeCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Создать промокод"""
    code = data.code or secrets.token_urlsafe(6).upper()
    
    existing = db.query(PromoCode).filter(PromoCode.code == code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Такой промокод уже существует")
    
    valid_until = None
    if data.valid_days:
        valid_until = datetime.utcnow() + timedelta(days=data.valid_days)
    
    promo = PromoCode(
        code=code,
        discount_type=data.discount_type,
        discount_value=data.discount_value,
        plan_id=data.plan_id,
        max_uses=data.max_uses,
        valid_until=valid_until,
        created_by=admin.id,
    )
    db.add(promo)
    db.commit()
    db.refresh(promo)
    
    return promo


@router.delete("/promo-codes/{promo_id}")
def delete_promo_code(
    promo_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Удалить промокод"""
    promo = db.query(PromoCode).filter(PromoCode.id == promo_id).first()
    if not promo:
        raise HTTPException(status_code=404, detail="Промокод не найден")
    
    db.delete(promo)
    db.commit()
    return {"message": "Промокод удалён"}


# ================== ТАРИФЫ ==================

@router.put("/plans/{plan_id}")
def update_plan(
    plan_id: int,
    name: Optional[str] = None,
    price_monthly: Optional[int] = None,
    max_bots: Optional[int] = None,
    max_blocks_per_bot: Optional[int] = None,
    is_active: Optional[bool] = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Редактировать тариф"""
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Тариф не найден")
    
    if name is not None:
        plan.name = name
    if price_monthly is not None:
        plan.price_monthly = price_monthly
    if max_bots is not None:
        plan.max_bots = max_bots
    if max_blocks_per_bot is not None:
        plan.max_blocks_per_bot = max_blocks_per_bot
    if is_active is not None:
        plan.is_active = is_active
    
    db.commit()
    return {"message": "Тариф обновлён", "plan": plan}
