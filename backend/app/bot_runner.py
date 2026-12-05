import asyncio
import os
import re
import logging
from datetime import datetime
from typing import Dict

from aiogram import Bot, Dispatcher, Router, F
from aiogram.types import Message, CallbackQuery, FSInputFile
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton
from aiogram.client.session.aiohttp import AiohttpSession
from sqlalchemy.orm import Session, joinedload

from app.database import SessionLocal
from app.models import (
    Bot as BotModel, Node, Edge, Event,
    Block, BlockElement, BlockLink, Variable, UserVariable, UserState
)

# Настройка логгера для этого файла
logger = logging.getLogger(__name__)


def resolve_file_path(file_url: str, file_path: str = None) -> str:
    """Определяет локальный путь к файлу"""
    if file_path and os.path.exists(file_path):
        return file_path
    if file_url and file_url.startswith("/files/"):
        relative = file_url.replace("/files/", "", 1)
        local_path = os.path.join("uploads", relative)
        if os.path.exists(local_path):
            return local_path
    return None


class VariableCache:
    """Кэш переменных для одного пользователя в рамках выполнения блока"""
    def __init__(self, db: Session, bot_id: int, user_id: str):
        self.db = db
        self.bot_id = bot_id
        self.user_id = user_id
        self._vars = {}

    def get(self, var_name: str) -> str:
        if var_name in self._vars:
            cached = self._vars[var_name]
            return cached["user_value"] if cached["user_value"] is not None else cached["default"]
        
        variable = self.db.query(Variable).filter(
            Variable.bot_id == self.bot_id, Variable.name == var_name
        ).first()
        
        if not variable:
            self._vars[var_name] = {"default": None, "user_value": None}
            return f"{{{var_name}}}"
            
        user_var = self.db.query(UserVariable).filter(
            UserVariable.bot_id == self.bot_id,
            UserVariable.user_id == self.user_id,
            UserVariable.variable_id == variable.id
        ).first()
        
        self._vars[var_name] = {
            "default": variable.default_value,
            "user_value": user_var.value if user_var else None
        }
        
        return self._vars[var_name]["user_value"] if self._vars[var_name]["user_value"] is not None else self._vars[var_name]["default"]

    def set(self, var_name: str, value: str):
        variable = self.db.query(Variable).filter(
            Variable.bot_id == self.bot_id, Variable.name == var_name
        ).first()
        
        if not variable:
            variable = Variable(bot_id=self.bot_id, name=var_name, default_value=value)
            self.db.add(variable)
            self.db.commit()
            self.db.refresh(variable)
            
        user_var = self.db.query(UserVariable).filter(
            UserVariable.bot_id == self.bot_id,
            UserVariable.user_id == self.user_id,
            UserVariable.variable_id == variable.id
        ).first()
        
        if user_var:
            user_var.value = value
        else:
            user_var = UserVariable(bot_id=self.bot_id, user_id=self.user_id, variable_id=variable.id, value=value)
            self.db.add(user_var)
            
        self.db.commit()
        self._vars[var_name] = {"default": variable.default_value, "user_value": value}


def render_text(text: str, var_cache: VariableCache) -> str:
    """Подставляет переменные {имя} в текст, используя кэш"""
    def replace_var(match):
        var_name = match.group(1)
        value = var_cache.get(var_name)
        return value if value is not None else match.group(0)
    return re.sub(r'\{([^}]+)\}', replace_var, text)


def save_user_variable(user_id: str, bot_id: int, var_name: str, value: str, db: Session):
    """Сохраняет значение переменной пользователя (для обратной совместимости)"""
    variable = db.query(Variable).filter(Variable.bot_id == bot_id, Variable.name == var_name).first()
    if not variable:
        variable = Variable(bot_id=bot_id, name=var_name)
        db.add(variable)
        db.commit()
        db.refresh(variable)
    
    user_var = db.query(UserVariable).filter(
        UserVariable.bot_id == bot_id,
        UserVariable.user_id == user_id,
        UserVariable.variable_id == variable.id
    ).first()
    
    if user_var:
        user_var.value = value
    else:
        user_var = UserVariable(bot_id=bot_id, user_id=user_id, variable_id=variable.id, value=value)
        db.add(user_var)
    db.commit()


class BotManager:
    """Управляет запуском всех ботов платформы"""
    def __init__(self):
        self.active_bots: Dict[int, dict] = {}
    
    async def start_all(self):
        db = SessionLocal()
        try:
            bots = db.query(BotModel).filter(BotModel.is_running == True).all()
            logger.info(f"🤖 Найдено ботов для запуска: {len(bots)}")
            for bot in bots:
                await self.start_bot(bot.id)
        finally:
            db.close()
    
    async def stop_bot(self, bot_id: int) -> bool:
        logger.info(f"🛑 Попытка остановить бота {bot_id}")
        if bot_id not in self.active_bots:
            db = SessionLocal()
            try:
                bot_model = db.query(BotModel).filter(BotModel.id == bot_id).first()
                if bot_model and bot_model.is_running:
                    bot_model.is_running = False
                    db.commit()
            finally:
                db.close()
            return True
        
        try:
            info = self.active_bots[bot_id]
            info["task"].cancel()
            try:
                await asyncio.wait_for(info["task"], timeout=5.0)
            except (asyncio.CancelledError, asyncio.TimeoutError):
                pass
            
            if hasattr(info["bot"], "session") and info["bot"].session:
                await info["bot"].session.close()
            
            if bot_id in self.active_bots:
                del self.active_bots[bot_id]
            
            db = SessionLocal()
            try:
                bot_model = db.query(BotModel).filter(BotModel.id == bot_id).first()
                if bot_model:
                    bot_model.is_running = False
                    db.commit()
            finally:
                db.close()
            return True
        except Exception as e:
            logger.error(f"❌ Ошибка при остановке бота {bot_id}: {e}")
            if bot_id in self.active_bots:
                del self.active_bots[bot_id]
            return False
    
    async def start_bot(self, bot_id: int) -> bool:
        if bot_id in self.active_bots:
            return False
        
        db = SessionLocal()
        try:
            bot_model = db.query(BotModel).filter(BotModel.id == bot_id).first()
            if not bot_model:
                return False
            
            blocks_count = db.query(Block).filter(Block.bot_id == bot_id).count()
            if blocks_count == 0:
                logger.warning(f"⚠️ У бота {bot_id} нет блоков.")
                return False
            
            proxy_vars = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]
            proxy_url = next((os.getenv(var) for var in proxy_vars if os.getenv(var)), None)
            
            session = AiohttpSession(proxy=proxy_url) if proxy_url else None
            bot = Bot(token=bot_model.telegram_bot_token, session=session) if session else Bot(token=bot_model.telegram_bot_token)
            
            dp = Dispatcher()
            router = create_block_router(bot_id)
            dp.include_router(router)
            
            task = asyncio.create_task(self._run_polling(bot, dp, bot_id))
            self.active_bots[bot_id] = {"bot": bot, "dispatcher": dp, "task": task}
            
            bot_model.is_running = True
            db.commit()
            logger.info(f"✅ Бот {bot_id} ({bot_model.name}) запущен")
            return True
        except Exception as e:
            logger.error(f"❌ Ошибка при запуске бота {bot_id}: {e}")
            return False
        finally:
            db.close()
    
    async def _run_polling(self, bot: Bot, dp: Dispatcher, bot_id: int):
        try:
            logger.info(f"📡 Polling для бота {bot_id} запущен")
            await dp.start_polling(bot)
        except asyncio.CancelledError:
            logger.info(f"🛑 Polling бота {bot_id} остановлен")
        except Exception as e:
            logger.error(f"❌ Polling бота {bot_id} упал: {e}")
        finally:
            if bot_id in self.active_bots:
                del self.active_bots[bot_id]


# === РЕЕСТР ОБРАБОТЧИКОВ ЭЛЕМЕНТОВ ===

async def handle_text(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    text = render_text(data.get("content", ""), var_cache)
    if isinstance(target, CallbackQuery):
        await target.message.answer(text)
    else:
        await target.answer(text)
    return True

async def handle_image(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    file_url = data.get("file_url", "")
    file_path = data.get("file_path")
    caption = render_text(data.get("caption", ""), var_cache)
    local_path = resolve_file_path(file_url, file_path)
    try:
        if local_path:
            file = FSInputFile(local_path)
            await (target.message.answer_photo(photo=file, caption=caption) if isinstance(target, CallbackQuery) else target.answer_photo(photo=file, caption=caption))
        elif file_url.startswith("http"):
            await (target.message.answer_photo(photo=file_url, caption=caption) if isinstance(target, CallbackQuery) else target.answer_photo(photo=file_url, caption=caption))
        else:
            await (target.message.answer("⚠️ Изображение недоступно") if isinstance(target, CallbackQuery) else target.answer("⚠️ Изображение недоступно"))
    except Exception as e:
        logger.error(f"❌ Ошибка отправки изображения: {e}")
    return True

async def handle_file(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    file_url = data.get("file_url", "")
    file_path = data.get("file_path")
    local_path = resolve_file_path(file_url, file_path)
    try:
        if local_path:
            file = FSInputFile(local_path)
            await (target.message.answer_document(document=file) if isinstance(target, CallbackQuery) else target.answer_document(document=file))
        elif file_url.startswith("http"):
            await (target.message.answer_document(document=file_url) if isinstance(target, CallbackQuery) else target.answer_document(document=file_url))
    except Exception as e:
        logger.error(f"❌ Ошибка отправки файла: {e}")
    return True

async def handle_button(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    buttons = data.get('buttons', [])
    message_text = data.get('text', 'Выберите действие:')
    
    if buttons and len(buttons) > 0:
        keyboard_rows = []
        for i, btn in enumerate(buttons):
            btn_text = btn.get('text', f'Кнопка {i+1}')
            if btn.get('type') == 'url' and btn.get('url'):
                keyboard_rows.append([InlineKeyboardButton(text=btn_text, url=btn['url'])])
            elif btn.get('type') == 'block' and btn.get('target_block_id'):
                keyboard_rows.append([InlineKeyboardButton(text=btn_text, callback_data=f"btn_menu:{bot_id}:{element.id}:{i}")])
        
        keyboard = InlineKeyboardMarkup(inline_keyboard=keyboard_rows) if keyboard_rows else None
        await (target.message.answer(message_text, reply_markup=keyboard) if isinstance(target, CallbackQuery) else target.answer(message_text, reply_markup=keyboard))
    else:
        target_block_id = data.get('target_block_id')
        btn_text = data.get('text', 'Перейти')
        if target_block_id:
            keyboard = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=btn_text, callback_data=f"btn_menu:{bot_id}:{element.id}:0")]])
            await (target.message.answer(message_text, reply_markup=keyboard) if isinstance(target, CallbackQuery) else target.answer(message_text, reply_markup=keyboard))
        else:
            await (target.message.answer(message_text) if isinstance(target, CallbackQuery) else target.answer(message_text))
    return True

async def handle_input(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    question = render_text(data.get("question", "Введите значение:"), var_cache)
    await (target.message.answer(question) if isinstance(target, CallbackQuery) else target.answer(question))
    
    var_name = data.get("variable", "")
    if var_name:
        user_id = str(target.from_user.id)
        existing_state = db.query(UserState).filter(UserState.bot_id == bot_id, UserState.user_id == user_id).first()
        
        if existing_state:
            existing_state.waiting_for = var_name
            existing_state.next_block_id = data.get("next_block_id")
            existing_state.updated_at = datetime.utcnow()
        else:
            db.add(UserState(bot_id=bot_id, user_id=user_id, waiting_for=var_name, next_block_id=data.get("next_block_id")))
        db.commit()
    return False

async def handle_variable(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    var_name = data.get("name")
    value = render_text(str(data.get("value", "")), var_cache)
    if var_name:
        var_cache.set(var_name, value)
    return True

async def handle_counter(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    var_name = data.get("variable", "")
    action = data.get("action", "add")
    value = float(data.get("value", 1))
    
    if var_name:
        current_str = var_cache.get(var_name) or "0"
        try:
            current = float(current_str)
        except ValueError:
            current = 0
        
        if action == "add": new_value = current + value
        elif action == "subtract": new_value = current - value
        elif action == "set": new_value = value
        elif action == "reset": new_value = 0
        else: new_value = current
        
        var_cache.set(var_name, str(new_value))
        logger.info(f"🔢 Счётчик {var_name}: {current} → {new_value}")
    return True

async def handle_condition(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    var_name = data.get("variable", "")
    operator = data.get("operator", "==")
    compare_value = str(data.get("value", "")).strip()
    actual_value = str(var_cache.get(var_name) or "").strip()
    
    result = False
    try:
        if operator in ["==", "!="]:
            try:
                result = (float(actual_value) == float(compare_value)) if operator == "==" else (float(actual_value) != float(compare_value))
            except ValueError:
                result = (actual_value.lower() == compare_value.lower()) if operator == "==" else (actual_value.lower() != compare_value.lower())
        elif operator == ">": result = float(actual_value) > float(compare_value)
        elif operator == "<": result = float(actual_value) < float(compare_value)
        elif operator == ">=": result = float(actual_value) >= float(compare_value)
        elif operator == "<=": result = float(actual_value) <= float(compare_value)
        elif operator == "contains": result = compare_value.lower() in actual_value.lower()
    except (ValueError, TypeError) as e:
        logger.warning(f"⚠️ Ошибка сравнения в условии: {e}")
        result = False
    
    logger.info(f"🔀 Условие: {var_name} ({actual_value}) {operator} {compare_value} = {result}")
    
    next_block_id = data.get("true_block_id") if result else data.get("false_block_id")
    if next_block_id:
        next_block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
        if next_block:
            await execute_block(next_block, target, bot_id, bot, db, depth=depth + 1)
            return False
    return True

async def handle_random(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    import random
    data = element.data or {}
    options = [opt for opt in data.get("options", []) if opt]
    if options:
        next_block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == random.choice(options), Block.bot_id == bot_id).first()
        if next_block:
            await execute_block(next_block, target, bot_id, bot, db, depth=depth + 1)
            return False
    return True

async def handle_delay(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    await asyncio.sleep(float((element.data or {}).get("seconds", 1)))
    return True

async def handle_game(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    question = render_text(data.get("question", ""), var_cache)
    options = data.get("options", [])
    quiz_buttons = [[InlineKeyboardButton(text=opt, callback_data=f"quiz_answer:{element.block_id}:{i}")] for i, opt in enumerate(options)]
    
    await (target.message.answer(question, reply_markup=InlineKeyboardMarkup(inline_keyboard=quiz_buttons)) if isinstance(target, CallbackQuery) else target.answer(question, reply_markup=InlineKeyboardMarkup(inline_keyboard=quiz_buttons)))
    return False

async def handle_payment(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    data = element.data or {}
    text = f"💰 {data.get('description', 'Оплата')}\nСумма: {data.get('amount', 0)} ₽\n\n(Оплата будет подключена позже)"
    await (target.message.answer(text) if isinstance(target, CallbackQuery) else target.answer(text))
    return True

ELEMENT_HANDLERS = {
    "text": handle_text, "image": handle_image, "file": handle_file, "button": handle_button,
    "input": handle_input, "variable": handle_variable, "counter": handle_counter,
    "condition": handle_condition, "random": handle_random, "delay": handle_delay,
    "game": handle_game, "payment": handle_payment,
}

MAX_DEPTH = 20

async def execute_block(block: Block, target, bot_id: int, bot: Bot, db: Session, depth: int = 0):
    if depth > MAX_DEPTH:
        logger.error(f"❌ Превышена максимальная глубина вложенности ({MAX_DEPTH}) в боте {bot_id}.")
        await (target.message.answer("⚠️ Ошибка: слишком много переходов.") if isinstance(target, CallbackQuery) else target.answer("⚠️ Ошибка: слишком много переходов."))
        return
    
    user_id = str(target.from_user.id)
    var_cache = VariableCache(db, bot_id, user_id)
    elements = sorted(block.elements, key=lambda e: e.sort_order)
    
    for element in elements:
        handler = ELEMENT_HANDLERS.get(element.element_type)
        if handler:
            should_continue = await handler(element, target, bot_id, bot, db, var_cache, depth)
            if not should_continue:
                break
        else:
            logger.warning(f"⚠️ Неизвестный тип элемента: {element.element_type}")


def create_block_router(bot_id: int) -> Router:
    router = Router()
    
    async def save_event(user_id: int, event_type: str, data: dict = None):
        db = SessionLocal()
        try:
            db.add(Event(bot_id=bot_id, user_id=str(user_id), event_type=event_type, data=data or {}))
            db.commit()
        except Exception as e:
            logger.error(f"❌ Ошибка события: {e}")
        finally:
            db.close()
    
    @router.message(CommandStart())
    async def start_handler(message: Message):
        await save_event(message.from_user.id, "start")
        db = SessionLocal()
        try:
            start_block = db.query(Block).options(joinedload(Block.elements)).filter(Block.bot_id == bot_id, Block.is_start == True).first()
            if not start_block:
                start_block = db.query(Block).filter(Block.bot_id == bot_id).first()
            
            if start_block:
                await execute_block(start_block, message, bot_id, message.bot, db)
            else:
                await message.answer("Бот не настроен. Создайте блоки в конструкторе.")
        finally:
            db.close()
    
    @router.callback_query(F.data.startswith("btn_menu:"))
    async def btn_menu_handler(callback: CallbackQuery):
        try:
            parts = callback.data.split(":")
            if len(parts) != 4:
                await callback.answer("❌ Ошибка формата кнопки", show_alert=True)
                return
            
            target_bot_id, element_id, button_idx = int(parts[1]), int(parts[2]), int(parts[3])
            if target_bot_id != bot_id:
                await callback.answer("❌ Ошибка: кнопка от другого бота", show_alert=True)
                return
            
            await save_event(callback.from_user.id, "button_click", {"element_id": element_id, "button_idx": button_idx})
            db = SessionLocal()
            try:
                element = db.query(BlockElement).filter(BlockElement.id == element_id, BlockElement.block.has(bot_id=bot_id)).first()
                if not element:
                    await callback.answer("❌ Кнопка не найдена", show_alert=True)
                    return
                
                data = element.data or {}
                buttons = data.get("buttons", [])
                
                if buttons and button_idx < len(buttons):
                    target_block_id = buttons[button_idx].get("target_block_id")
                else:
                    target_block_id = data.get("target_block_id")
                
                if target_block_id:
                    target_block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == target_block_id, Block.bot_id == bot_id).first()
                    if target_block:
                        await callback.answer()
                        await execute_block(target_block, callback, bot_id, callback.bot, db)
                        return
                await callback.answer("⚙️ Действие не настроено", show_alert=True)
            finally:
                db.close()
        except Exception as e:
            logger.error(f"❌ Ошибка в btn_menu_handler: {e}", exc_info=True)
            await callback.answer("❌ Произошла ошибка", show_alert=True)
    
    @router.callback_query(F.data.startswith("goto_block:"))
    async def goto_block_handler(callback: CallbackQuery):
        block_id = int(callback.data.split(":")[1])
        await save_event(callback.from_user.id, "goto_block", {"block_id": block_id})
        db = SessionLocal()
        try:
            block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == block_id, Block.bot_id == bot_id).first()
            if block:
                await execute_block(block, callback, bot_id, callback.bot, db)
            await callback.answer()
        finally:
            db.close()
    
    @router.callback_query(F.data.startswith("quiz_answer:"))
    async def quiz_handler(callback: CallbackQuery):
        parts = callback.data.split(":")
        block_id, answer_idx = int(parts[1]), int(parts[2])
        await save_event(callback.from_user.id, "quiz_answer", {"block_id": block_id, "answer": answer_idx})
        db = SessionLocal()
        try:
            block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == block_id).first()
            game_element = next((el for el in block.elements if el.element_type == "game"), None)
            
            if game_element:
                data = game_element.data or {}
                correct = data.get("correct_answer")
                options = data.get("options", [])
                
                if correct is not None and answer_idx == correct:
                    await callback.answer("✅ Правильно!", show_alert=True)
                else:
                    correct_text = options[correct] if correct is not None and correct < len(options) else "?"
                    await callback.answer(f"❌ Неправильно. Верно: {correct_text}", show_alert=True)
                
                next_block_id = data.get("next_block_id")
                if next_block_id:
                    next_block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
                    if next_block:
                        await execute_block(next_block, callback, bot_id, callback.bot, db)
        finally:
            db.close()
    
    @router.message()
    async def text_input_handler(message: Message):
        user_id = str(message.from_user.id)
        user_text = message.text.strip()
        db = SessionLocal()
        try:
            state = db.query(UserState).filter(UserState.bot_id == bot_id, UserState.user_id == user_id).first()
            
            if state and state.waiting_for:
                var_name = state.waiting_for
                save_user_variable(user_id, bot_id, var_name, message.text, db)
                
                db.add(Event(bot_id=bot_id, user_id=user_id, event_type="input_received", data={"variable": var_name, "value": message.text}))
                db.commit()
                
                next_block_id = state.next_block_id
                db.delete(state)
                db.commit()

                if next_block_id:
                    next_block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
                    if next_block:
                        await execute_block(next_block, message, bot_id, message.bot, db)
                else:
                    await message.answer("Спасибо! ✅")
                return
            
            # Проверка команд и триггеров
            all_blocks = db.query(Block).filter(Block.bot_id == bot_id).all()
            for block in all_blocks:
                for element in block.elements:
                    if element.element_type == "command":
                        data = element.data or {}
                        trigger = data.get("trigger", "").strip()
                        if not trigger:
                            continue
                        
                        matches = (user_text == trigger) if trigger.startswith("/") else (user_text.lower() == trigger.lower())
                        if matches:
                            logger.info(f"⌨️ Команда '{trigger}' → блок {block.id}")
                            target_block_id = data.get("target_block_id")
                            if target_block_id:
                                target_block = db.query(Block).options(joinedload(Block.elements)).filter(Block.id == target_block_id, Block.bot_id == bot_id).first()
                                if target_block:
                                    await execute_block(target_block, message, bot_id, message.bot, db)
                            else:
                                await execute_block(block, message, bot_id, message.bot, db)
                            return
            
            await message.answer("Не понимаю команду. Напишите /start для начала.")
        finally:
            db.close()
    
    return router

bot_manager = BotManager()