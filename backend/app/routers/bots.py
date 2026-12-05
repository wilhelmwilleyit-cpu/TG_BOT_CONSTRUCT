from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models import Bot, User
from app.schemas import BotCreate, BotResponse
from app.auth import get_current_user
from app.bot_runner import bot_manager
from app.subscription import get_user_plan, check_bot_limit

router = APIRouter(prefix="/bots", tags=["bots"])


@router.post("/", response_model=BotResponse)
def create_bot(
    bot_data: BotCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    check_bot_limit(current_user, db)
    # Проверяем, что токен не занят
    existing_bot = db.query(Bot).filter(Bot.telegram_bot_token == bot_data.telegram_bot_token).first()
    if existing_bot:
        raise HTTPException(status_code=400, detail="Бот с таким токеном уже существует")
    
    bot = Bot(
        owner_id=current_user.id,
        name=bot_data.name,
        telegram_bot_token=bot_data.telegram_bot_token,
        is_running=False
    )
    db.add(bot)
    db.commit()
    db.refresh(bot)
    return bot


@router.get("/", response_model=List[BotResponse])
def get_my_bots(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 🔑 Админ видит ВСЕ боты, обычный пользователь — только свои
    if current_user.is_admin:
        bots = db.query(Bot).all()
    else:
        bots = db.query(Bot).filter(Bot.owner_id == current_user.id).all()
    return bots


@router.get("/{bot_id}", response_model=BotResponse)
def get_bot(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 🔑 Админ может открыть любой бот по ID
    if current_user.is_admin:
        bot = db.query(Bot).filter(Bot.id == bot_id).first()
    else:
        bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
        
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    return bot


@router.delete("/{bot_id}")
def delete_bot(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 🔑 Админ может удалить любой бот
    if current_user.is_admin:
        bot = db.query(Bot).filter(Bot.id == bot_id).first()
    else:
        bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
        
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    db.delete(bot)
    db.commit()
    return {"message": "Бот удалён"}


@router.post("/{bot_id}/start")
async def start_bot(
    bot_id: int, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    # 🔑 Админ может запустить любой бот
    if current_user.is_admin:
        bot = db.query(Bot).filter(Bot.id == bot_id).first()
    else:
        bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
        
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    # Если бот уже "запущен" в БД, но не в памяти — сбросим статус
    if bot.is_running and bot_id not in bot_manager.active_bots:
        print(f"⚠️ Бот {bot_id} помечен как запущенный, но процесс не найден. Сбрасываю статус.")
        bot.is_running = False
        db.commit()
    
    result = await bot_manager.start_bot(bot_id)
    if not result:
        raise HTTPException(status_code=400, detail="Не удалось запустить бота. Проверьте наличие блоков.")
    
    return {"message": "Бот запущен", "is_running": True}


@router.post("/{bot_id}/stop")
async def stop_bot(
    bot_id: int, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    # 🔑 Админ может остановить любой бот
    if current_user.is_admin:
        bot = db.query(Bot).filter(Bot.id == bot_id).first()
    else:
        bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
        
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    # Пытаемся остановить через менеджер
    await bot_manager.stop_bot(bot_id)
    
    # В любом случае обновляем статус в БД
    bot.is_running = False
    db.commit()
    
    return {"message": "Бот остановлен", "is_running": False}