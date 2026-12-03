from datetime import datetime
from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.models import User, Subscription, Plan, Bot, Block

from fastapi import Depends, HTTPException
from app.auth import get_current_user


def get_user_plan(user: User, db: Session) -> tuple:
    """Возвращает (subscription, plan) пользователя"""
    subscription = db.query(Subscription).filter(
        Subscription.user_id == user.id,
        Subscription.status == "active",
        (Subscription.expires_at == None) | (Subscription.expires_at > datetime.utcnow())
    ).first()
    
    if not subscription:
        # Автоматически даём бесплатный тариф
        free_plan = db.query(Plan).filter(Plan.slug == "start").first()
        if not free_plan:
            raise HTTPException(status_code=500, detail="Бесплатный тариф не настроен")
        
        subscription = Subscription(
            user_id=user.id,
            plan_id=free_plan.id,
            status="active",
            expires_at=None,  # бессрочно
        )
        db.add(subscription)
        db.commit()
        db.refresh(subscription)
    
    return subscription, subscription.plan


def check_expired_subscriptions(db: Session):
    """Проверяет и блокирует истёкшие подписки"""
    expired = db.query(Subscription).filter(
        Subscription.status == "active",
        Subscription.expires_at != None,
        Subscription.expires_at <= datetime.utcnow()
    ).all()
    
    for sub in expired:
        sub.status = "expired"
        print(f"⏰ Подписка пользователя {sub.user_id} истекла")
    
    if expired:
        db.commit()
    
    return len(expired)


def check_bot_limit(user: User, db: Session):
    """Проверяет лимит ботов по тарифу"""
    _, plan = get_user_plan(user, db)
    bot_count = db.query(Bot).filter(Bot.owner_id == user.id).count()
    
    if bot_count >= plan.max_bots:
        raise HTTPException(
            status_code=403,
            detail=f"Достигнут лимит ботов ({plan.max_bots}). Обновите тариф."
        )


def check_block_limit(bot_id: int, user: User, db: Session):
    """Проверяет лимит блоков в боте"""
    _, plan = get_user_plan(user, db)
    block_count = db.query(Block).filter(Block.bot_id == bot_id).count()
    
    if block_count >= plan.max_blocks_per_bot:
        raise HTTPException(
            status_code=403,
            detail=f"Достигнут лимит блоков ({plan.max_blocks_per_bot}). Обновите тариф."
        )


def check_element_allowed(element_type: str, user: User, db: Session):
    """Проверяет, доступен ли тип элемента на текущем тарифе"""
    _, plan = get_user_plan(user, db)
    
    if element_type not in plan.allowed_elements:
        raise HTTPException(
            status_code=403,
            detail=f"Элемент '{element_type}' недоступен на тарифе '{plan.name}'. Обновите тариф."
        )
def is_user_admin(user: User) -> bool:
    """Проверяет, является ли пользователь админом"""
    return getattr(user, 'is_admin', False)


def require_admin(
    current_user: User = Depends(get_current_user)
) -> User:
    """Проверяет, что пользователь админ"""
    if not getattr(current_user, 'is_admin', False):
        raise HTTPException(
            status_code=403,
            detail="Доступ только для администраторов"
        )
    return current_user