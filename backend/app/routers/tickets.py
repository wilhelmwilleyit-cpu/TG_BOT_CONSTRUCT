from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime

from app.database import get_db
from app.models import User, Ticket, TicketMessage, Bot
from app.auth import get_current_user
from app.subscription import require_admin

router = APIRouter(prefix="/tickets", tags=["tickets"])


class TicketCreate(BaseModel):
    subject: str
    content: str
    bot_id: Optional[int] = None
    priority: str = "normal"


class TicketMessageCreate(BaseModel):
    content: str


# ================== ПОЛЬЗОВАТЕЛЬСКИЕ ЭНДПОИНТЫ ==================

@router.post("/")
def create_ticket(
    data: TicketCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Создать тикет"""
    if data.bot_id:
        bot = db.query(Bot).filter(Bot.id == data.bot_id).first()
        if not bot:
            raise HTTPException(status_code=404, detail="Бот не найден")
        if bot.owner_id != current_user.id:
            raise HTTPException(status_code=403, detail="Нет доступа к боту")
    
    ticket = Ticket(
        user_id=current_user.id,
        subject=data.subject,
        bot_id=data.bot_id,
        priority=data.priority,
        status="open",
    )
    db.add(ticket)
    db.flush()
    
    # Первое сообщение
    message = TicketMessage(
        ticket_id=ticket.id,
        sender_id=current_user.id,
        content=data.content,
        is_admin_message=False,
    )
    db.add(message)
    db.commit()
    db.refresh(ticket)
    
    return ticket


@router.get("/my")
def get_my_tickets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Мои тикеты"""
    tickets = db.query(Ticket).filter(
        Ticket.user_id == current_user.id
    ).order_by(Ticket.last_message_at.desc()).all()
    
    result = []
    for ticket in tickets:
        messages_count = db.query(TicketMessage).filter(
            TicketMessage.ticket_id == ticket.id
        ).count()
        
        bot_name = None
        if ticket.bot_id:
            bot = db.query(Bot).filter(Bot.id == ticket.bot_id).first()
            if bot:
                bot_name = bot.name
        
        result.append({
            "id": ticket.id,
            "subject": ticket.subject,
            "status": ticket.status,
            "priority": ticket.priority,
            "bot_name": bot_name,
            "messages_count": messages_count,
            "created_at": ticket.created_at,
            "last_message_at": ticket.last_message_at,
        })
    
    return result


@router.get("/{ticket_id}")
def get_ticket(
    ticket_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Получить тикет с сообщениями"""
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Тикет не найден")
    
    # Пользователь может смотреть только свои тикеты
    if not current_user.is_admin and ticket.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    messages = []
    for msg in ticket.messages:
        sender = db.query(User).filter(User.id == msg.sender_id).first()
        messages.append({
            "id": msg.id,
            "content": msg.content,
            "is_admin_message": msg.is_admin_message,
            "sender_email": sender.email if sender else "unknown",
            "created_at": msg.created_at,
        })
    
    user = db.query(User).filter(User.id == ticket.user_id).first()
    bot = None
    if ticket.bot_id:
        bot = db.query(Bot).filter(Bot.id == ticket.bot_id).first()
    
    return {
        "ticket": {
            "id": ticket.id,
            "subject": ticket.subject,
            "status": ticket.status,
            "priority": ticket.priority,
            "created_at": ticket.created_at,
            "user_email": user.email if user else None,
            "bot_name": bot.name if bot else None,
        },
        "messages": messages,
    }


@router.post("/{ticket_id}/messages")
def add_message(
    ticket_id: int,
    data: TicketMessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Добавить сообщение в тикет"""
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Тикет не найден")
    
    # Проверка доступа
    if not current_user.is_admin and ticket.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    # Если тикет закрыт — только админ может писать
    if ticket.status == "closed" and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Тикет закрыт")
    
    message = TicketMessage(
        ticket_id=ticket_id,
        sender_id=current_user.id,
        content=data.content,
        is_admin_message=current_user.is_admin,
    )
    db.add(message)
    
    # Обновляем время последнего сообщения
    ticket.last_message_at = datetime.utcnow()
    if ticket.status == "resolved":
        ticket.status = "open"
    
    db.commit()
    db.refresh(message)
    
    return {"message": "Сообщение добавлено", "id": message.id}


# ================== АДМИНСКИЕ ЭНДПОИНТЫ ==================

@router.get("/admin/all")
def get_all_tickets(
    status: Optional[str] = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Все тикеты (для админа)"""
    query = db.query(Ticket)
    if status:
        query = query.filter(Ticket.status == status)
    
    tickets = query.order_by(Ticket.last_message_at.desc()).all()
    
    result = []
    for ticket in tickets:
        user = db.query(User).filter(User.id == ticket.user_id).first()
        messages_count = db.query(TicketMessage).filter(
            TicketMessage.ticket_id == ticket.id
        ).count()
        
        bot_name = None
        if ticket.bot_id:
            bot = db.query(Bot).filter(Bot.id == ticket.bot_id).first()
            if bot:
                bot_name = bot.name
        
        result.append({
            "id": ticket.id,
            "subject": ticket.subject,
            "status": ticket.status,
            "priority": ticket.priority,
            "user_email": user.email if user else "unknown",
            "user_id": ticket.user_id,
            "bot_name": bot_name,
            "messages_count": messages_count,
            "created_at": ticket.created_at,
            "last_message_at": ticket.last_message_at,
        })
    
    return result


@router.put("/{ticket_id}/status")
def update_ticket_status(
    ticket_id: int,
    status: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Изменить статус тикета (только админ)"""
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Тикет не найден")
    
    if status not in ["open", "in_progress", "resolved", "closed"]:
        raise HTTPException(status_code=400, detail="Неверный статус")
    
    ticket.status = status
    if not ticket.assigned_to:
        ticket.assigned_to = admin.id
    
    db.commit()
    return {"message": f"Статус изменён на {status}"}
