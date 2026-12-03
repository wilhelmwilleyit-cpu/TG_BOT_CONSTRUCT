from pydantic import BaseModel
from datetime import datetime
from typing import Optional, List

# === Пользователи ===

class UserCreate(BaseModel):
    email: str
    password: str

class UserResponse(BaseModel):
    id: int
    email: str
    created_at: datetime
    
    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str

# === Боты ===

class BotCreate(BaseModel):
    name: str
    telegram_bot_token: str

class BotResponse(BaseModel):
    id: int
    name: str
    telegram_bot_token: str
    is_running: bool
    created_at: datetime
    
    class Config:
        from_attributes = True

# === Экраны ===

class ButtonCreate(BaseModel):
    text: str
    action_type: str
    action_value: str
    sort_order: int = 0

class ButtonResponse(BaseModel):
    id: int
    text: str
    action_type: str
    action_value: str
    sort_order: int
    
    class Config:
        from_attributes = True

class ScreenCreate(BaseModel):
    key: str
    title: str
    text: str
    is_start: bool = False
    sort_order: int = 0

class ScreenUpdate(BaseModel):
    title: Optional[str] = None
    text: Optional[str] = None
    is_start: Optional[bool] = None
    sort_order: Optional[int] = None

class ScreenResponse(BaseModel):
    id: int
    key: str
    title: str
    text: str
    is_start: bool
    sort_order: int
    buttons: List[ButtonResponse] = []
    
    class Config:
        from_attributes = True

# === Товары ===

class ProductCreate(BaseModel):
    name: str
    price: float
    description: str
    image_url: Optional[str] = None

class ProductUpdate(BaseModel):
    name: Optional[str] = None
    price: Optional[float] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    is_active: Optional[bool] = None

class ProductResponse(BaseModel):
    id: int
    name: str
    price: float
    description: str
    image_url: Optional[str]
    is_active: bool
    created_at: datetime
    
    class Config:
        from_attributes = True

# === Сообщения ===

class MessageCreate(BaseModel):
    key: str
    text: str

class MessageResponse(BaseModel):
    id: int
    key: str
    text: str
    
    class Config:
        from_attributes = True