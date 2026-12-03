from app.database import SessionLocal, engine, Base
from app.models import Plan, User
import secrets

def seed():
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    
    plans_data = [
        {
            "name": "Старт",
            "slug": "start",
            "description": "Для знакомства с платформой",
            "max_bots": 1,
            "max_blocks_per_bot": 10,
            "max_elements_per_block": 20,
            "allowed_elements": ["text", "button", "image", "command", "variable"],
            "price_monthly": 0,
            "price_yearly": 0,
            "is_free": True,
        },
        {
            "name": "Бизнес",
            "slug": "business",
            "description": "Для малого бизнеса и магазинов",
            "max_bots": 5,
            "max_blocks_per_bot": 100,
            "max_elements_per_block": 100,
            "allowed_elements": ["text", "button", "image", "command", "variable", 
                                 "condition", "counter", "input", "payment", "delay"],
            "price_monthly": 990,
            "price_yearly": 9900,
            "is_free": False,
        },
        {
            "name": "Про",
            "slug": "pro",
            "description": "Для агентств и крупных проектов",
            "max_bots": 999,
            "max_blocks_per_bot": 999,
            "max_elements_per_block": 999,
            "allowed_elements": ["text", "button", "image", "file", "command", "variable",
                                 "condition", "counter", "input", "payment", "delay",
                                 "random", "game", "post"],
            "price_monthly": 2990,
            "price_yearly": 29900,
            "is_free": False,
        },
    ]
    
    for plan_data in plans_data:
        existing = db.query(Plan).filter(Plan.slug == plan_data["slug"]).first()
        if not existing:
            plan = Plan(**plan_data)
            db.add(plan)
            print(f"✅ Создан тариф: {plan_data['name']}")
        else:
            print(f"ℹ️  Тариф {plan_data['name']} уже существует")
    
    db.commit()
    db.close()
    print("✅ Инициализация завершена")

if __name__ == "__main__":
    seed()