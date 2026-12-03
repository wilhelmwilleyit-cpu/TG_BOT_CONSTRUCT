from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.database import engine, Base

from app.bot_runner import bot_manager
from fastapi.staticfiles import StaticFiles

import asyncio
from app.database import SessionLocal
from app.subscription import check_expired_subscriptions
from app.routers import users, bots, nodes, blocks, plans, promo, referrals, admin , tickets

async def periodic_subscription_check():
    """Периодическая проверка истёкших подписок"""
    while True:
        try:
            db = SessionLocal()
            count = check_expired_subscriptions(db)
            if count > 0:
                print(f"⏰ Автоматически истекло подписок: {count}")
            db.close()
        except Exception as e:
            print(f"❌ Ошибка проверки подписок: {e}")
        
        # Проверяем каждый час
        await asyncio.sleep(3600)


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("🚀 Платформа запускается...")
    Base.metadata.create_all(bind=engine)
    
    # Запускаем фоновую задачу
    check_task = asyncio.create_task(periodic_subscription_check())
    
    await bot_manager.start_all()
    print("✅ Платформа готова!")
    
    yield
    
    print("👋 Платформа останавливается...")
    check_task.cancel()
    
    for bot_id in list(bot_manager.active_bots.keys()):
        await bot_manager.stop_bot(bot_id)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    print("🚀 Платформа запускается...")
    Base.metadata.create_all(bind=engine)
    await bot_manager.start_all()
    print("✅ Платформа готова!")
    
    yield
    
    # Shutdown
    print("👋 Платформа останавливается...")
    for bot_id in list(bot_manager.active_bots.keys()):
        await bot_manager.stop_bot(bot_id)

app = FastAPI(title="Bot Builder Platform", version="1.0.0", lifespan=lifespan)
@app.on_event("shutdown")
async def shutdown_event():
    """Останавливает всех ботов при завершении приложения"""
    print("🛑 Остановка сервера, завершаю ботов...")
    bot_ids = list(bot_manager.active_bots.keys())
    for bot_id in bot_ids:
        await bot_manager.stop_bot(bot_id)
    print("✅ Все боты остановлены")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(admin.router)
app.include_router(users.router)
app.include_router(bots.router)
app.include_router(nodes.router)
app.include_router(blocks.router)
app.include_router(plans.router)
app.include_router(promo.router)
app.include_router(referrals.router)

app.include_router(tickets.router)
app.mount("/files", StaticFiles(directory="uploads"), name="files")

@app.get("/")
def root():
    return {"message": "Bot Builder Platform API"}


@app.get("/status")
def status():
    return {
        "active_bots": len(bot_manager.active_bots),
        "bot_ids": list(bot_manager.active_bots.keys())
    }