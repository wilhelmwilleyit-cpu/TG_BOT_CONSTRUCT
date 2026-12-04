import logging
import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.database import engine, Base, SessionLocal
from app.bot_runner import bot_manager
from app.subscription import check_expired_subscriptions
from app.routers import users, bots, nodes, blocks, plans, promo, referrals, admin, tickets

# 1. Настройка логирования (заменяет print)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    handlers=[
        logging.StreamHandler(),  # Вывод в консоль
        # logging.FileHandler("platform.log", encoding="utf-8")  # Раскомментируйте для записи в файл
    ]
)
logger = logging.getLogger(__name__)


async def periodic_subscription_check():
    """Периодическая проверка истёкших подписок (каждый час)"""
    while True:
        try:
            # Ждем 1 час перед проверкой (или можно поставить 60 для тестов)
            await asyncio.sleep(3600) 
            
            db = SessionLocal()
            try:
                count = check_expired_subscriptions(db)
                if count > 0:
                    logger.info(f"⏰ Автоматически истекло подписок: {count}")
            finally:
                db.close()
                
        except asyncio.CancelledError:
            logger.info("🛑 Фоновая задача проверки подписок корректно отменена")
            break
        except Exception as e:
            logger.error(f"❌ Ошибка в задаче проверки подписок: {e}", exc_info=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # === ЗАПУСК (STARTUP) ===
    logger.info("🚀 Платформа запускается...")
    
    Base.metadata.create_all(bind=engine)
    logger.info("✅ База данных инициализирована")

    # Запускаем фоновые задачи
    check_task = asyncio.create_task(periodic_subscription_check())
    cleanup_task = asyncio.create_task(cleanup_old_user_states())  # 🔑 Новая задача
    logger.info("✅ Фоновые задачи запущены")

    await bot_manager.start_all()
    logger.info("✅ Платформа готова к работе!")

    yield

    # === ОСТАНОВКА (SHUTDOWN) ===
    logger.info("👋 Платформа останавливается...")
    
    check_task.cancel()
    cleanup_task.cancel()  # 🔑 Отменяем новую задачу
    try:
        await check_task
        await cleanup_task
    except asyncio.CancelledError:
        pass

    bot_ids = list(bot_manager.active_bots.keys())
    logger.info(f"🛑 Остановка {len(bot_ids)} активных ботов...")
    for bot_id in bot_ids:
        await bot_manager.stop_bot(bot_id)
    
    logger.info("✅ Все процессы корректно завершены")

# Инициализация приложения с переданным lifespan
app = FastAPI(
    title="Bot Builder Platform", 
    version="1.0.0", 
    lifespan=lifespan
)

# CORS (ВАЖНО: В продакшене замените "*" на конкретный домен, например "https://mybotplatform.com")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Подключение роутеров
app.include_router(admin.router)
app.include_router(users.router)
app.include_router(bots.router)
app.include_router(nodes.router)
app.include_router(blocks.router)
app.include_router(plans.router)
app.include_router(promo.router)
app.include_router(referrals.router)
app.include_router(tickets.router)

# Раздача статических файлов (загруженные пользователями файлы)
app.mount("/files", StaticFiles(directory="uploads"), name="files")

async def cleanup_old_user_states():
    """Очищает старые состояния пользователей (старше 1 часа)"""
    from app.models import UserState
    from datetime import datetime, timedelta
    
    while True:
        try:
            await asyncio.sleep(3600)  # Проверяем каждый час
            
            db = SessionLocal()
            try:
                # Удаляем состояния старше 1 часа
                cutoff_time = datetime.utcnow() - timedelta(hours=1)
                deleted_count = db.query(UserState).filter(
                    UserState.updated_at < cutoff_time
                ).delete()
                
                db.commit()
                
                if deleted_count > 0:
                    logger.info(f"🧹 Очищено {deleted_count} старых состояний пользователей")
            finally:
                db.close()
                
        except asyncio.CancelledError:
            logger.info("🛑 Задача очистки состояний отменена")
            break
        except Exception as e:
            logger.error(f"❌ Ошибка очистки состояний: {e}", exc_info=True)
@app.get("/")
def root():
    return {"message": "Bot Builder Platform API is running"}


@app.get("/status")
def status():
    return {
        "active_bots": len(bot_manager.active_bots),
        "bot_ids": list(bot_manager.active_bots.keys())
    }