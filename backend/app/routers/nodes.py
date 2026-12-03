from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from typing import List
import os
import uuid
from pathlib import Path

from app.database import get_db
from app.models import Bot, Node, Edge, File, User
from app.auth import get_current_user

router = APIRouter(prefix="/nodes", tags=["nodes"])

UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)


# ====== НОДЫ ======

@router.get("/bots/{bot_id}/nodes")
def get_nodes(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    nodes = db.query(Node).filter(Node.bot_id == bot_id).all()
    return [
        {
            "id": node.id,
            "node_type": node.node_type,
            "title": node.title,
            "position": {"x": node.position_x, "y": node.position_y},
            "data": node.data,
            "is_start": node.is_start,
        }
        for node in nodes
    ]


@router.post("/bots/{bot_id}/nodes")
def create_node(
    bot_id: int,
    node_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    # Если это start - сбросим другие start
    if node_data.get("is_start"):
        db.query(Node).filter(Node.bot_id == bot_id, Node.is_start == True).update({Node.is_start: False})
    
    node = Node(
        bot_id=bot_id,
        node_type=node_data.get("node_type", "screen"),
        title=node_data.get("title", "Новая нода"),
        position_x=node_data.get("position", {}).get("x", 0),
        position_y=node_data.get("position", {}).get("y", 0),
        data=node_data.get("data", {}),
        is_start=node_data.get("is_start", False),
    )
    db.add(node)
    db.commit()
    db.refresh(node)
    
    return {
        "id": node.id,
        "node_type": node.node_type,
        "title": node.title,
        "position": {"x": node.position_x, "y": node.position_y},
        "data": node.data,
        "is_start": node.is_start,
    }


@router.put("/nodes/{node_id}")
def update_node(
    node_id: int,
    node_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    node = db.query(Node).filter(Node.id == node_id).first()
    if not node:
        raise HTTPException(status_code=404, detail="Нода не найдена")
    
    bot = db.query(Bot).filter(Bot.id == node.bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    if "title" in node_data:
        node.title = node_data["title"]
    if "position" in node_data:
        node.position_x = node_data["position"].get("x", node.position_x)
        node.position_y = node_data["position"].get("y", node.position_y)
    if "data" in node_data:
        node.data = node_data["data"]
    if "is_start" in node_data:
        if node_data["is_start"]:
            db.query(Node).filter(Node.bot_id == node.bot_id, Node.is_start == True).update({Node.is_start: False})
        node.is_start = node_data["is_start"]
    
    db.commit()
    db.refresh(node)
    
    return {
        "id": node.id,
        "node_type": node.node_type,
        "title": node.title,
        "position": {"x": node.position_x, "y": node.position_y},
        "data": node.data,
        "is_start": node.is_start,
    }


@router.delete("/nodes/{node_id}")
def delete_node(
    node_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    node = db.query(Node).filter(Node.id == node_id).first()
    if not node:
        raise HTTPException(status_code=404, detail="Нода не найдена")
    
    bot = db.query(Bot).filter(Bot.id == node.bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    # Удаляем связанные edges
    db.query(Edge).filter((Edge.source_node_id == node_id) | (Edge.target_node_id == node_id)).delete()
    db.delete(node)
    db.commit()
    return {"message": "Нода удалена"}


# ====== EDGES (СВЯЗИ) ======

@router.get("/bots/{bot_id}/edges")
def get_edges(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    edges = db.query(Edge).filter(Edge.bot_id == bot_id).all()
    return [
        {
            "id": edge.id,
            "source": edge.source_node_id,
            "target": edge.target_node_id,
            "label": edge.label,
            "condition": edge.condition,
        }
        for edge in edges
    ]


@router.post("/bots/{bot_id}/edges")
def create_edge(
    bot_id: int,
    edge_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    edge = Edge(
        bot_id=bot_id,
        source_node_id=edge_data["source"],
        target_node_id=edge_data["target"],
        label=edge_data.get("label"),
        condition=edge_data.get("condition"),
    )
    db.add(edge)
    db.commit()
    db.refresh(edge)
    
    return {
        "id": edge.id,
        "source": edge.source_node_id,
        "target": edge.target_node_id,
        "label": edge.label,
        "condition": edge.condition,
    }

@router.put("/edges/{edge_id}")
def update_edge(
    edge_id: int,
    edge_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    edge = db.query(Edge).filter(Edge.id == edge_id).first()
    if not edge:
        raise HTTPException(status_code=404, detail="Связь не найдена")
    
    bot = db.query(Bot).filter(Bot.id == edge.bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    if "label" in edge_data:
        edge.label = edge_data["label"]
    if "condition" in edge_data:
        edge.condition = edge_data["condition"]
    
    db.commit()
    db.refresh(edge)
    
    return {
        "id": edge.id,
        "source": edge.source_node_id,
        "target": edge.target_node_id,
        "label": edge.label,
        "condition": edge.condition,
    }
@router.delete("/edges/{edge_id}")
def delete_edge(
    edge_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    edge = db.query(Edge).filter(Edge.id == edge_id).first()
    if not edge:
        raise HTTPException(status_code=404, detail="Связь не найдена")
    
    bot = db.query(Bot).filter(Bot.id == edge.bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=403, detail="Нет доступа")
    
    db.delete(edge)
    db.commit()
    return {"message": "Связь удалена"}


# ====== ФАЙЛЫ ======

@router.post("/bots/{bot_id}/files")
async def upload_file(
    bot_id: int,
    file: UploadFile = File(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    # Генерируем уникальное имя
    ext = Path(file.filename).suffix
    unique_name = f"{uuid.uuid4()}{ext}"
    bot_dir = UPLOAD_DIR / str(bot_id)
    bot_dir.mkdir(exist_ok=True)
    file_path = bot_dir / unique_name
    
    # Сохраняем файл
    content = await file.read()
    with open(file_path, "wb") as f:
        f.write(content)
    
    # Определяем тип
    file_type = "document"
    if ext.lower() in [".jpg", ".jpeg", ".png", ".gif", ".webp"]:
        file_type = "image"
    elif ext.lower() in [".mp4", ".mov", ".avi"]:
        file_type = "video"
    elif ext.lower() in [".mp3", ".wav", ".ogg"]:
        file_type = "audio"
    
    # Сохраняем в БД
    file_record = File(
        bot_id=bot_id,
        filename=unique_name,
        original_name=file.filename,
        file_path=str(file_path),
        file_type=file_type,
        file_size=len(content),
    )
    db.add(file_record)
    db.commit()
    db.refresh(file_record)
    
    return {
        "id": file_record.id,
        "filename": unique_name,
        "original_name": file.filename,
        "file_type": file_type,
        "file_size": file_record.file_size,
        "url": f"/files/{bot_id}/{unique_name}",
    }


@router.get("/bots/{bot_id}/files")
def get_files(
    bot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bot = db.query(Bot).filter(Bot.id == bot_id, Bot.owner_id == current_user.id).first()
    if not bot:
        raise HTTPException(status_code=404, detail="Бот не найден")
    
    files = db.query(File).filter(File.bot_id == bot_id).all()
    return [
        {
            "id": f.id,
            "filename": f.filename,
            "original_name": f.original_name,
            "file_type": f.file_type,
            "file_size": f.file_size,
            "url": f"/files/{bot_id}/{f.filename}",
        }
        for f in files
    ]