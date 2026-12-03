from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
import secrets
from app.database import get_db
from app.models import User, Referral, Subscription, Plan
from app.auth import get_current_user

router = APIRouter(prefix="/referrals", tags=["referrals"])


@router.get("/my-code")
def get_my_referral_code(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Получить свой реферальный код"""
    if not current_user.referral_code:
        current_user.referral_code = secrets.token_urlsafe(8)
        db.commit()
        db.refresh(current_user)
    
    return {"referral_code": current_user.referral_code}


@router.post("/register-with-referral")
def register_referral(
    referrer_code: str,
    new_user_id: int,
    db: Session = Depends(get_db)
):
    """Регистрация по реферальному коду"""
    referrer = db.query(User).filter(User.referral_code == referrer_code).first()
    if not referrer:
        raise HTTPException(status_code=400, detail="Неверный реферальный код")
    
    if referrer.id == new_user_id:
        raise HTTPException(status_code=400, detail="Нельзя использовать свой код")
    
    # Проверяем, не был ли уже зарегистрирован
    existing = db.query(Referral).filter(Referral.referred_id == new_user_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Реферал уже зарегистрирован")
    
    referral = Referral(
        referrer_id=referrer.id,
        referred_id=new_user_id,
        referral_code=referrer_code,
    )
    db.add(referral)
    
    # Бонус рефералу: 3 дня бесплатной подписки
    free_plan = db.query(Plan).filter(Plan.slug == "start").first()
    if free_plan:
        bonus_sub = Subscription(
            user_id=new_user_id,
            plan_id=free_plan.id,
            status="active",
            expires_at=datetime.utcnow() + timedelta(days=3),
            grant_reason="referral",
            granted_by=referrer.id,
        )
        db.add(bonus_sub)
    
    db.commit()
    return {"message": "Реферал зарегистрирован"}


@router.get("/my-stats")
def get_my_stats(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Статистика по рефералам"""
    referrals = db.query(Referral).filter(Referral.referrer_id == current_user.id).all()
    
    return {
        "total_referrals": len(referrals),
        "activated": len([r for r in referrals if r.status == "activated"]),
        "pending": len([r for r in referrals if r.status == "pending"]),
        "referrals": referrals,
    }
