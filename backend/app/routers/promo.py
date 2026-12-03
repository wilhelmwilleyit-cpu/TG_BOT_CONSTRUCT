from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
import secrets
from datetime import datetime
from app.database import get_db
from app.models import PromoCode, User, Plan
from app.auth import get_current_user
from app.subscription import is_user_admin

router = APIRouter(prefix="/promo", tags=["promo"])


class PromoCreate(BaseModel):
    code: Optional[str] = None
    discount_type: str = "percent"
    discount_value: int = 10
    plan_id: Optional[int] = None
    max_uses: int = 1
    valid_days: Optional[int] = 30


@router.post("/generate")
def generate_promo(
    data: PromoCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Генерация промокода (только для админов)"""
    if not is_user_admin(current_user):
        raise HTTPException(status_code=403, detail="Только для админов")
    
    code = data.code or secrets.token_urlsafe(8).upper()
    
    existing = db.query(PromoCode).filter(PromoCode.code == code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Такой промокод уже существует")
    
    valid_until = None
    if data.valid_days:
        from datetime import timedelta
        valid_until = datetime.utcnow() + timedelta(days=data.valid_days)
    
    promo = PromoCode(
        code=code,
        discount_type=data.discount_type,
        discount_value=data.discount_value,
        plan_id=data.plan_id,
        max_uses=data.max_uses,
        valid_until=valid_until,
        created_by=current_user.id,
    )
    db.add(promo)
    db.commit()
    db.refresh(promo)
    
    return promo


@router.get("/")
def list_promos(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Список промокодов (только для админов)"""
    if not is_user_admin(current_user):
        raise HTTPException(status_code=403, detail="Только для админов")
    
    promos = db.query(PromoCode).order_by(PromoCode.created_at.desc()).all()
    return promos


@router.delete("/{promo_id}")
def delete_promo(
    promo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Удаление промокода"""
    if not is_user_admin(current_user):
        raise HTTPException(status_code=403, detail="Только для админов")
    
    promo = db.query(PromoCode).filter(PromoCode.id == promo_id).first()
    if not promo:
        raise HTTPException(status_code=404, detail="Промокод не найден")
    
    db.delete(promo)
    db.commit()
    return {"message": "Промокод удалён"}
