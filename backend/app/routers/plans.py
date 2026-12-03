from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from app.database import get_db
from app.models import Plan, Subscription, User, PromoCode, PromoCodeUsage
from app.auth import get_current_user
from app.subscription import get_user_plan, check_expired_subscriptions

router = APIRouter(prefix="/plans", tags=["plans"])


@router.get("/")
def get_all_plans(db: Session = Depends(get_db)):
    """Список всех активных тарифов"""
    plans = db.query(Plan).filter(Plan.is_active == True).order_by(Plan.price_monthly).all()
    return plans


@router.get("/current")
def get_current_plan(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Текущий тариф пользователя"""
    subscription, plan = get_user_plan(current_user, db)
    
    # Подсчитываем использование
    from app.models import Bot, Block
    bots_count = db.query(Bot).filter(Bot.owner_id == current_user.id).count()
    
    return {
        "subscription": {
            "id": subscription.id,
            "status": subscription.status,
            "starts_at": subscription.starts_at,
            "expires_at": subscription.expires_at,
            "auto_renew": subscription.auto_renew,
        },
        "plan": {
            "id": plan.id,
            "name": plan.name,
            "slug": plan.slug,
            "max_bots": plan.max_bots,
            "max_blocks_per_bot": plan.max_blocks_per_bot,
            "allowed_elements": plan.allowed_elements,
            "price_monthly": plan.price_monthly,
            "is_free": plan.is_free,
        },
        "usage": {
            "bots": bots_count,
            "bots_limit": plan.max_bots,
        }
    }


@router.post("/subscribe/{plan_id}")
def subscribe(
    plan_id: int,
    promo_code: str = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Оформить подписку (пока без реальных платежей)"""
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Тариф не найден")
    
    if plan.is_free:
        # Бесплатный тариф — просто активируем
        pass
    
    # Деактивируем старые подписки
    old_subs = db.query(Subscription).filter(
        Subscription.user_id == current_user.id,
        Subscription.status == "active"
    ).all()
    for sub in old_subs:
        sub.status = "cancelled"
    
    # Проверяем промокод
    discount_days = 0
    if promo_code:
        promo = db.query(PromoCode).filter(
            PromoCode.code == promo_code,
            PromoCode.is_active == True,
            (PromoCode.valid_until == None) | (PromoCode.valid_until > datetime.utcnow()),
            (PromoCode.max_uses == 0) | (PromoCode.current_uses < PromoCode.max_uses)
        ).first()
        
        if not promo:
            raise HTTPException(status_code=400, detail="Промокод недействителен")
        
        if promo.discount_type == "free_days":
            discount_days = promo.discount_value
        
        promo.current_uses += 1
        usage = PromoCodeUsage(
            promo_code_id=promo.id,
            user_id=current_user.id,
        )
        db.add(usage)
    
    # Создаём подписку
    expires_at = datetime.utcnow() + timedelta(days=30 + discount_days)
    
    subscription = Subscription(
        user_id=current_user.id,
        plan_id=plan_id,
        status="active",
        expires_at=expires_at,
    )
    db.add(subscription)
    db.commit()
    
    return {
        "message": "Подписка активирована",
        "expires_at": expires_at,
        "discount_days": discount_days,
    }


@router.post("/check-expired")
def check_expired(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Ручной запуск проверки истёкших подписок"""
    from app.subscription import is_user_admin
    if not is_user_admin(current_user):
        raise HTTPException(status_code=403, detail="Только для админов")
    
    count = check_expired_subscriptions(db)
    return {"expired_count": count}
