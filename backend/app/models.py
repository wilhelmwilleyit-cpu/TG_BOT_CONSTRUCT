from sqlalchemy import Column, Integer, String, DateTime, JSON, Boolean, ForeignKey, Float, Text, Enum as SQLEnum, UniqueConstraint
from sqlalchemy.orm import relationship
from datetime import datetime
import enum

from app.database import Base

class UserState(Base):
    """Состояние ожидания ввода от пользователя"""
    __tablename__ = "user_states"
    
    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    user_id = Column(String)  # Telegram ID
    waiting_for = Column(String)  # Имя переменной, которую ждем
    next_block_id = Column(Integer, nullable=True)  # Куда перейти после ввода
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Уникальный индекс: один пользователь может иметь только одно состояние в одном боте
    __table_args__ = (
        UniqueConstraint('bot_id', 'user_id', name='unique_user_state_per_bot'),
    )
class NodeType(str, enum.Enum):
    SCREEN = "screen"
    INPUT = "input"
    CONDITION = "condition"
    ACTION = "action"
    MEDIA = "media"
    QUIZ = "quiz"
    PAYMENT = "payment"
    WEBHOOK = "webhook"
    START = "start"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True)
    hashed_password = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)

    bots = relationship("Bot", back_populates="owner", cascade="all, delete-orphan")
    # Реферальный код пользователя
    referral_code = Column(String, unique=True, index=True, nullable=True)
    
    # Флаг админа
    is_admin = Column(Boolean, default=False)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    
    bots = relationship("Bot", back_populates="owner")
    subscriptions = relationship("Subscription", back_populates="user", foreign_keys="[Subscription.user_id]")

class Bot(Base):
    __tablename__ = "bots"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"))
    name = Column(String)
    telegram_bot_token = Column(String, unique=True)
    is_running = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    owner = relationship("User", back_populates="bots")
    nodes = relationship("Node", back_populates="bot", cascade="all, delete-orphan")
    edges = relationship("Edge", back_populates="bot", cascade="all, delete-orphan")
    
    files = relationship("File", back_populates="bot", cascade="all, delete-orphan")
    events = relationship("Event", back_populates="bot", cascade="all, delete-orphan")
    orders = relationship("Order", back_populates="bot", cascade="all, delete-orphan")
    blocks = relationship("Block", back_populates="bot", cascade="all, delete-orphan")

class Node(Base):
    """Универсальная нода бота"""
    __tablename__ = "nodes"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    node_type = Column(String)  # screen, input, condition, etc.
    title = Column(String)  # Название для отображения в конструкторе
    
    # Позиция на холсте
    position_x = Column(Float, default=0)
    position_y = Column(Float, default=0)
    
    # Данные ноды (JSON)
    data = Column(JSON, default=dict)
    
    # Флаг стартовой ноды
    is_start = Column(Boolean, default=False)
    
    created_at = Column(DateTime, default=datetime.utcnow)

    bot = relationship("Bot", back_populates="nodes")


class Edge(Base):
    """Связь между нодами"""
    __tablename__ = "edges"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    source_node_id = Column(Integer, ForeignKey("nodes.id"))
    target_node_id = Column(Integer, ForeignKey("nodes.id"))
    
    # Текст кнопки (для screen нод)
    label = Column(String, nullable=True)
    
    # Условие (для condition нод)
    condition = Column(String, nullable=True)  # "yes", "no", "equals:value"
    
    created_at = Column(DateTime, default=datetime.utcnow)

    bot = relationship("Bot", back_populates="edges")
    source_node = relationship("Node", foreign_keys=[source_node_id])
    target_node = relationship("Node", foreign_keys=[target_node_id])


class File(Base):
    """Загруженные файлы"""
    __tablename__ = "files"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    filename = Column(String)
    original_name = Column(String)
    file_path = Column(String)
    file_type = Column(String)  # image, video, document, audio
    file_size = Column(Integer)
    created_at = Column(DateTime, default=datetime.utcnow)

    bot = relationship("Bot", back_populates="files")


class Event(Base):
    """События аналитики"""
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    user_id = Column(String)
    event_type = Column(String)
    data = Column(JSON, default=dict)
    timestamp = Column(DateTime, default=datetime.utcnow)

    bot = relationship("Bot", back_populates="events")


class Order(Base):
    """Заказы"""
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    user_id = Column(String)
    user_name = Column(String, nullable=True)
    items = Column(JSON, default=list)
    total_price = Column(Float)
    status = Column(String, default="new")  # new, paid, shipped, completed
    created_at = Column(DateTime, default=datetime.utcnow)

    bot = relationship("Bot", back_populates="orders")



# ==========================================
# НОВАЯ АРХИТЕКТУРА: СВОБОДНЫЕ БЛОКИ
# ==========================================

class Block(Base):
    """Блок бота — контейнер для элементов"""
    __tablename__ = "blocks"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    title = Column(String)
    position_x = Column(Float, default=0)
    position_y = Column(Float, default=0)
    is_start = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    bot = relationship("Bot", back_populates="blocks")
    elements = relationship("BlockElement", back_populates="block", cascade="all, delete-orphan", order_by="BlockElement.sort_order")


class BlockElement(Base):
    """Элемент внутри блока"""
    __tablename__ = "block_elements"

    id = Column(Integer, primary_key=True, index=True)
    block_id = Column(Integer, ForeignKey("blocks.id"))
    element_type = Column(String)  # text, image, video, file, button, input, variable, condition, payment, game, delay, link
    sort_order = Column(Integer, default=0)
    data = Column(JSON, default=dict)  # настройки элемента
    created_at = Column(DateTime, default=datetime.utcnow)

    block = relationship("Block", back_populates="elements")


class BlockLink(Base):
    """Связь между блоками"""
    __tablename__ = "block_links"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    source_block_id = Column(Integer, ForeignKey("blocks.id"))
    target_block_id = Column(Integer, ForeignKey("blocks.id"))
    label = Column(String, nullable=True)  # текст кнопки
    condition = Column(String, nullable=True)  # условие перехода
    created_at = Column(DateTime, default=datetime.utcnow)

    source_block = relationship("Block", foreign_keys=[source_block_id])
    target_block = relationship("Block", foreign_keys=[target_block_id])


class Variable(Base):
    """Определение переменной бота"""
    __tablename__ = "variables"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    name = Column(String)  # имя, возраст, оплачено
    default_value = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class UserVariable(Base):
    """Значение переменной для конкретного пользователя"""
    __tablename__ = "user_variables"

    id = Column(Integer, primary_key=True, index=True)
    bot_id = Column(Integer, ForeignKey("bots.id"))
    user_id = Column(String)  # Telegram ID
    variable_id = Column(Integer, ForeignKey("variables.id"))
    value = Column(String, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)




class Plan(Base):
    """Тарифные планы"""
    __tablename__ = "plans"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)  # "Старт", "Бизнес", "Про"
    slug = Column(String, unique=True, nullable=False)
    description = Column(Text, nullable=True)
    
    # Лимиты
    max_bots = Column(Integer, default=1)
    max_blocks_per_bot = Column(Integer, default=10)
    max_elements_per_block = Column(Integer, default=20)
    
    # Доступные типы элементов
    allowed_elements = Column(JSON, default=list)  # ["text", "button", ...]
    
    # Цена
    price_monthly = Column(Integer, default=0)  # в рублях
    price_yearly = Column(Integer, default=0)
    
    # Флаги
    is_active = Column(Boolean, default=True)
    is_free = Column(Boolean, default=False)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    
    subscriptions = relationship("Subscription", back_populates="plan")


class Subscription(Base):
    """Подписки пользователей"""
    __tablename__ = "subscriptions"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    plan_id = Column(Integer, ForeignKey("plans.id"), nullable=False)
    
    starts_at = Column(DateTime, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)
    
    # Статус: active, expired, cancelled, pending
    status = Column(String, default="active")
    
    # Автопродление
    auto_renew = Column(Boolean, default=False)
    
    # Ссылка на платёж (если есть)
    payment_id = Column(String, nullable=True)
    
    # Кто выдал (для ручного назначения админом)
    granted_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    grant_reason = Column(String, nullable=True)  # "manual", "promo", "referral"
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    user = relationship("User", back_populates="subscriptions", foreign_keys=[user_id])
    plan = relationship("Plan", back_populates="subscriptions")
    granter = relationship("User", foreign_keys=[granted_by])


class PromoCode(Base):
    """Промокоды"""
    __tablename__ = "promo_codes"
    
    id = Column(Integer, primary_key=True, index=True)
    code = Column(String, unique=True, nullable=False, index=True)
    
    # Тип скидки: percent или fixed
    discount_type = Column(String, default="percent")  # "percent", "fixed", "free_days"
    discount_value = Column(Integer, default=0)  # 20 = 20%, 500 = 500₽, 30 = 30 дней бесплатно
    
    # К какому тарифу применяется (nullable = ко всем)
    plan_id = Column(Integer, ForeignKey("plans.id"), nullable=True)
    
    # Лимиты использования
    max_uses = Column(Integer, default=1)  # 0 = безлимит
    current_uses = Column(Integer, default=0)
    
    # Срок действия
    valid_from = Column(DateTime, default=datetime.utcnow)
    valid_until = Column(DateTime, nullable=True)
    
    is_active = Column(Boolean, default=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)  # админ
    
    created_at = Column(DateTime, default=datetime.utcnow)
    
    plan = relationship("Plan")
    usages = relationship("PromoCodeUsage", back_populates="promo_code")


class PromoCodeUsage(Base):
    """История использования промокодов"""
    __tablename__ = "promo_code_usages"
    
    id = Column(Integer, primary_key=True, index=True)
    promo_code_id = Column(Integer, ForeignKey("promo_codes.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    used_at = Column(DateTime, default=datetime.utcnow)
    
    promo_code = relationship("PromoCode", back_populates="usages")
    user = relationship("User")


class Referral(Base):
    """Реферальная программа"""
    __tablename__ = "referrals"
    
    id = Column(Integer, primary_key=True, index=True)
    referrer_id = Column(Integer, ForeignKey("users.id"), nullable=False)  # кто пригласил
    referred_id = Column(Integer, ForeignKey("users.id"), nullable=False)  # кого пригласили
    
    # Реферальный код пригласившего
    referral_code = Column(String, nullable=False)
    
    # Бонусы
    referrer_bonus_days = Column(Integer, default=7)  # дней бесплатной подписки
    referred_bonus_days = Column(Integer, default=3)
    
    # Статус: pending, activated, paid
    status = Column(String, default="pending")
    
    # Активируется после первой оплаты реферала
    activated_at = Column(DateTime, nullable=True)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    
    referrer = relationship("User", foreign_keys=[referrer_id], backref="referrals_made")
    referred = relationship("User", foreign_keys=[referred_id], backref="referred_by")



class Ticket(Base):
    """Тикеты техподдержки"""
    __tablename__ = "tickets"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    subject = Column(String, nullable=False)
    status = Column(String, default="open")  # open, in_progress, resolved, closed
    priority = Column(String, default="normal")  # low, normal, high, urgent
    
    # Связь с ботом (опционально, если вопрос по конкретному боту)
    bot_id = Column(Integer, ForeignKey("bots.id"), nullable=True)
    
    # Кто назначен (админ)
    assigned_to = Column(Integer, ForeignKey("users.id"), nullable=True)
    
    # Последнее сообщение (для сортировки)
    last_message_at = Column(DateTime, default=datetime.utcnow)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    user = relationship("User", foreign_keys=[user_id], backref="tickets")
    bot = relationship("Bot")
    assigned_admin = relationship("User", foreign_keys=[assigned_to])
    messages = relationship("TicketMessage", back_populates="ticket", order_by="TicketMessage.created_at")


class TicketMessage(Base):
    """Сообщения в тикетах"""
    __tablename__ = "ticket_messages"
    
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), nullable=False)
    sender_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    content = Column(Text, nullable=False)
    is_admin_message = Column(Boolean, default=False)  # True если пишет админ
    
    created_at = Column(DateTime, default=datetime.utcnow)
    
    ticket = relationship("Ticket", back_populates="messages")
    sender = relationship("User")