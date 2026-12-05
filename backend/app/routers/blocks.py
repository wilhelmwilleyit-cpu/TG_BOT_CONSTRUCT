from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from sqlalchemy import or_
from app.database import get_db
from app.models import Bot, Block, BlockElement, Variable, BlockLink, User, UserVariable
from app.auth import get_current_user
from app.subscription import (
    get_user_plan, 
    check_block_limit, 
    check_element_allowed
)

router = APIRouter(prefix="/blocks", tags=["blocks"])


# ====== БЛОКИ ======

@router.get("/bots/{bot_id}")
def get_blocks(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    # Админы могут смотреть любые боты
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    blocks = db.query(Block).filter(Block.bot_id == bot_id).all()
    
    return [
        {
            "id": b.id,
            "title": b.title,
            "position": {"x": b.position_x, "y": b.position_y},
            "is_start": b.is_start,
            "elements": [
                {
                    "id": e.id,
                    "element_type": e.element_type,
                    "sort_order": e.sort_order,
                    "data": e.data,
                }
                for e in b.elements
            ],
        }
        for b in blocks
    ]


@router.post("/bots/{bot_id}")
def create_block(
    bot_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    # Проверка доступа (админ или владелец)
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    # Проверка лимита блоков
    check_block_limit(bot_id, current_user, db)
    
    # Если новый блок стартовый — сбрасываем у других
    if data.get("is_start"):
        db.query(Block).filter(
            Block.bot_id == bot_id,
            Block.is_start == True
        ).update({Block.is_start: False})
    
    block = Block(
        bot_id=bot_id,
        title=data.get("title", "Новый блок"),
        position_x=data.get("position", {}).get("x", 100),
        position_y=data.get("position", {}).get("y", 100),
        is_start=data.get("is_start", False),
    )
    db.add(block)
    db.commit()
    db.refresh(block)
    
    return {
        "id": block.id,
        "title": block.title,
        "position": {"x": block.position_x, "y": block.position_y},
        "is_start": block.is_start
    }


@router.put("/{block_id}")
def update_block(
    block_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    block = db.query(Block).filter(Block.id == block_id).first()
    if not block:
        raise HTTPException(status_code=404, detail="Блок не найден")
    
    bot = db.query(Bot).filter(Bot.id == block.bot_id).first()
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    if "title" in data:
        block.title = data["title"]
    if "position" in data:
        block.position_x = data["position"].get("x", block.position_x)
        block.position_y = data["position"].get("y", block.position_y)
    if "is_start" in data:
        if data["is_start"]:
            db.query(Block).filter(
                Block.bot_id == block.bot_id,
                Block.is_start == True
            ).update({Block.is_start: False})
        block.is_start = data["is_start"]
    
    db.commit()
    db.refresh(block)
    return {
        "id": block.id,
        "title": block.title,
        "is_start": block.is_start
    }


@router.delete("/{block_id}")
def delete_block(
    block_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Удаляет блок"""
    print(f"🗑️ Удаление блока {block_id}")
    
    block = db.query(Block).filter(Block.id == block_id).first()
    if not block:
        print(f"❌ Блок {block_id} не найден")
        raise HTTPException(status_code=404, detail="Блок не найден")
    
    bot = db.query(Bot).filter(Bot.id == block.bot_id).first()
    if not current_user.is_admin and bot.owner_id != current_user.id:
        print(f"❌ Нет доступа к боту {block.bot_id}")
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    # Удаляем связанные связи
    links_deleted = db.query(BlockLink).filter(
        (BlockLink.source_block_id == block_id) | 
        (BlockLink.target_block_id == block_id)
    ).delete()
    print(f"🗑️ Удалено связей: {links_deleted}")
    
    # Удаляем сам блок (каскадно удалит элементы)
    db.delete(block)
    db.commit()
    
    print(f"✅ Блок {block_id} удалён")
    # Находим все элементы бота, у которых в data есть target_block_id == block_id
    elements_with_refs = db.query(BlockElement).join(Block).filter(
        Block.bot_id == block.bot_id,
        BlockElement.data.isnot(None)
    ).all()

    cleaned_count = 0
    for el in elements_with_refs:
        if not isinstance(el.data, dict):
            continue
        
        changed = False
        
        # Одиночная кнопка
        if el.data.get("target_block_id") == block_id:
            del el.data["target_block_id"]
            changed = True
        
        # Меню кнопок
        if "buttons" in el.data and isinstance(el.data["buttons"], list):
            new_buttons = [b for b in el.data["buttons"] if b.get("target_block_id") != block_id]
            if len(new_buttons) != len(el.data["buttons"]):
                el.data["buttons"] = new_buttons
                changed = True
        
        # Условие
        if el.data.get("true_block_id") == block_id:
            del el.data["true_block_id"]
            changed = True
        if el.data.get("false_block_id") == block_id:
            del el.data["false_block_id"]
            changed = True
        
        # Поле ввода
        if el.data.get("next_block_id") == block_id:
            del el.data["next_block_id"]
            changed = True
        
        # Игра
        if el.data.get("correct_block_id") == block_id:
            del el.data["correct_block_id"]
            changed = True
        if el.data.get("wrong_block_id") == block_id:
            del el.data["wrong_block_id"]
            changed = True
        
        # Пост, задержка, переменная, счётчик, файл, изображение
        if el.data.get("next_block_id") == block_id:
            del el.data["next_block_id"]
            changed = True
        
        # Оплата
        if el.data.get("success_block_id") == block_id:
            del el.data["success_block_id"]
            changed = True
        if el.data.get("fail_block_id") == block_id:
            del el.data["fail_block_id"]
            changed = True
        
        if changed:
            cleaned_count += 1

    if cleaned_count > 0:
        db.commit()
        print(f"🧹 Очищено битых ссылок в {cleaned_count} элементах")
    return {"message": "Блок удалён", "id": block_id}


# ====== ЭЛЕМЕНТЫ ======

@router.post("/{block_id}/elements")
def add_element(
    block_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    block = db.query(Block).filter(Block.id == block_id).first()
    if not block:
        raise HTTPException(status_code=404, detail="Блок не найден")
    
    bot = db.query(Bot).filter(Bot.id == block.bot_id).first()
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    # Проверка доступности типа элемента по тарифу
    element_type = data.get("element_type", "text")
    check_element_allowed(element_type, current_user, db)
    
    # Определяем порядок
    max_order = db.query(BlockElement).filter(
        BlockElement.block_id == block_id
    ).count()
    
    element = BlockElement(
        block_id=block_id,
        element_type=element_type,
        sort_order=data.get("sort_order", max_order),
        data=data.get("data", {}),
    )
    db.add(element)
    db.commit()
    db.refresh(element)
    
    return {
        "id": element.id,
        "element_type": element.element_type,
        "sort_order": element.sort_order,
        "data": element.data
    }


@router.put("/elements/{element_id}")
def update_element(
    element_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    element = db.query(BlockElement).filter(BlockElement.id == element_id).first()
    if not element:
        raise HTTPException(status_code=404, detail="Элемент не найден")
    
    block = db.query(Block).filter(Block.id == element.block_id).first()
    bot = db.query(Bot).filter(Bot.id == block.bot_id).first()
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    if "data" in data:
        element.data = data["data"]
    if "sort_order" in data:
        element.sort_order = data["sort_order"]
    if "element_type" in data:
        element.element_type = data["element_type"]
    
    db.commit()
    db.refresh(element)
    return {
        "id": element.id,
        "element_type": element.element_type,
        "data": element.data
    }


@router.delete("/elements/{element_id}")
def delete_element(
    element_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Удаляет элемент"""
    element = db.query(BlockElement).filter(BlockElement.id == element_id).first()
    if not element:
        raise HTTPException(status_code=404, detail="Элемент не найден")
    
    block = db.query(Block).filter(Block.id == element.block_id).first()
    bot = db.query(Bot).filter(Bot.id == block.bot_id).first()
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    db.delete(element)
    db.commit()
    return {"message": "Элемент удалён", "id": element_id}


# ====== СВЯЗИ ======

@router.get("/bots/{bot_id}/links")
def get_links(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    links = db.query(BlockLink).filter(BlockLink.bot_id == bot_id).all()
    return [
        {
            "id": l.id,
            "source": l.source_block_id,
            "target": l.target_block_id,
            "label": l.label,
            "condition": l.condition
        }
        for l in links
    ]


@router.post("/bots/{bot_id}/links")
def create_link(
    bot_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    link = BlockLink(
        bot_id=bot_id,
        source_block_id=data["source"],
        target_block_id=data["target"],
        label=data.get("label"),
        condition=data.get("condition"),
    )
    db.add(link)
    db.commit()
    db.refresh(link)
    return {
        "id": link.id,
        "source": link.source_block_id,
        "target": link.target_block_id,
        "label": link.label
    }


@router.delete("/links/{link_id}")
def delete_link(
    link_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    link = db.query(BlockLink).filter(BlockLink.id == link_id).first()
    if not link:
        raise HTTPException(status_code=404, detail="Связь не найдена")
    
    bot = db.query(Bot).filter(Bot.id == link.bot_id).first()
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    db.delete(link)
    db.commit()
    return {"message": "Связь удалена"}


# ====== ПЕРЕМЕННЫЕ ======

@router.get("/bots/{bot_id}/variables")
def get_variables(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    variables = db.query(Variable).filter(Variable.bot_id == bot_id).all()
    return [
        {
            "id": v.id,
            "name": v.name,
            "default_value": v.default_value
        }
        for v in variables
    ]


@router.post("/bots/{bot_id}/variables")
def create_variable(
    bot_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    if not current_user.is_admin and bot.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    # Проверка уникальности имени
    existing = db.query(Variable).filter(
        Variable.bot_id == bot_id,
        Variable.name == data.get("name")
    ).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail="Переменная с таким именем уже существует"
        )
    
    variable = Variable(
        bot_id=bot_id,
        name=data.get("name"),
        default_value=data.get("default_value")
    )
    db.add(variable)
    db.commit()
    db.refresh(variable)
    return {
        "id": variable.id,
        "name": variable.name,
        "default_value": variable.default_value
    }


@router.delete("/variables/{variable_id}")
def delete_variable(
    variable_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Удаляет переменную бота"""
    print(f"🗑️ Удаление переменной {variable_id}")
    
    variable = db.query(Variable).filter(Variable.id == variable_id).first()
    if not variable:
        print(f"❌ Переменная {variable_id} не найдена")
        raise HTTPException(status_code=404, detail="Переменная не найдена")
    
    # Проверяем доступ к боту
    bot = db.query(Bot).filter(Bot.id == variable.bot_id).first()
    if not current_user.is_admin and bot.owner_id != current_user.id:
        print(f"❌ Нет доступа к боту")
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    print(f"✅ Нашли переменную: {variable.name} (бот {variable.bot_id})")
    
    # Удаляем связанные значения пользователей
    deleted_count = db.query(UserVariable).filter(
        UserVariable.variable_id == variable_id
    ).delete()
    print(f"🗑️ Удалено UserVariable: {deleted_count}")
    
    # Удаляем саму переменную
    db.delete(variable)
    db.commit()
    
    print(f"✅ Переменная {variable_id} удалена")
    return {"message": "Переменная удалена", "id": variable_id}