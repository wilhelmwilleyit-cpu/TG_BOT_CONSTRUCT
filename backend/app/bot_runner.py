import asyncio
import os
import re
from typing import Dict
from aiogram import Bot, Dispatcher, Router, F
from aiogram.types import Message, CallbackQuery, FSInputFile
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton
from aiogram.client.session.aiohttp import AiohttpSession

from app.database import SessionLocal
from sqlalchemy.orm import Session, joinedload


from app.models import (
    Bot as BotModel, Node, Edge, Event,
    Block, BlockElement, BlockLink, Variable, UserVariable
)



def resolve_file_path(file_url: str, file_path: str = None) -> str:
    """Определяет локальный путь к файлу"""
    # Если есть прямой путь и файл существует
    if file_path and os.path.exists(file_path):
        return file_path
    
    # Если URL вида /files/1/uuid.jpg — строим локальный путь
    if file_url and file_url.startswith("/files/"):
        relative = file_url.replace("/files/", "", 1)  # "1/uuid.jpg"
        local_path = os.path.join("uploads", relative)
        if os.path.exists(local_path):
            return local_path
    
    return None


class BotManager:
    """Управляет запуском всех ботов платформы"""
    
    def __init__(self):
        self.active_bots: Dict[int, dict] = {}
    
    async def start_all(self):
        """Запускает все боты с is_running=True при старте приложения"""
        db = SessionLocal()
        try:
            bots = db.query(BotModel).filter(BotModel.is_running == True).all()
            print(f"🤖 Найдено ботов для запуска: {len(bots)}")
            for bot in bots:
                await self.start_bot(bot.id)
        finally:
            db.close()
    
    async def stop_bot(self, bot_id: int) -> bool:
        """Останавливает бота"""
        print(f"🛑 Попытка остановить бота {bot_id}")
        
        if bot_id not in self.active_bots:
            print(f"⚠️ Бот {bot_id} не найден в активных процессах")
            db = SessionLocal()
            try:
                bot_model = db.query(BotModel).filter(BotModel.id == bot_id).first()
                if bot_model and bot_model.is_running:
                    bot_model.is_running = False
                    db.commit()
                    print(f"✅ Статус бота {bot_id} обновлён в БД")
            finally:
                db.close()
            return True
        
        try:
            info = self.active_bots[bot_id]
            
            # Останавливаем polling
            info["task"].cancel()
            try:
                await asyncio.wait_for(info["task"], timeout=5.0)
            except (asyncio.CancelledError, asyncio.TimeoutError):
                pass
            except Exception as e:
                print(f"⚠️ Ошибка при ожидании остановки: {e}")
            
            # Закрываем сессию бота
            try:
                if hasattr(info["bot"], "session") and info["bot"].session:
                    await info["bot"].session.close()
            except Exception as e:
                print(f"⚠️ Ошибка закрытия сессии: {e}")
            
            # Удаляем из активных
            if bot_id in self.active_bots:
                del self.active_bots[bot_id]
            
            # Обновляем флаг в БД
            db = SessionLocal()
            try:
                bot_model = db.query(BotModel).filter(BotModel.id == bot_id).first()
                if bot_model:
                    bot_model.is_running = False
                    db.commit()
            finally:
                db.close()
            
            print(f"✅ Бот {bot_id} остановлен")
            return True
            
        except Exception as e:
            print(f"❌ Ошибка при остановке бота {bot_id}: {e}")
            # Удаляем из памяти в любом случае
            if bot_id in self.active_bots:
                del self.active_bots[bot_id]
            return False
    
    async def start_bot(self, bot_id: int) -> bool:
        """Запускает конкретного бота"""
        if bot_id in self.active_bots:
            print(f"⚠️ Бот {bot_id} уже запущен")
            return False
        
        db = SessionLocal()
        try:
            bot_model = db.query(BotModel).filter(BotModel.id == bot_id).first()
            if not bot_model:
                print(f"❌ Бот {bot_id} не найден")
                return False
            
            # Проверяем, есть ли у бота хотя бы один блок
            blocks_count = db.query(Block).filter(Block.bot_id == bot_id).count()
            if blocks_count == 0:
                print(f"⚠️ У бота {bot_id} нет блоков. Создайте их в конструкторе.")
                return False
            
            proxy_vars = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]
            proxy_url = None
            for var in proxy_vars:
                value = os.getenv(var)
                if value:
                    proxy_url = value
                    print(f"🌐 Бот {bot_id}: прокси из {var}")
                    break
            
            session = AiohttpSession(proxy=proxy_url) if proxy_url else None
            
            if session:
                bot = Bot(token=bot_model.telegram_bot_token, session=session)
            else:
                bot = Bot(token=bot_model.telegram_bot_token)
            
            dp = Dispatcher()
            router = create_block_router(bot_id)
            dp.include_router(router)
            
            task = asyncio.create_task(self._run_polling(bot, dp, bot_id))
            
            self.active_bots[bot_id] = {
                "bot": bot,
                "dispatcher": dp,
                "task": task,
            }
            
            bot_model.is_running = True
            db.commit()
            
            print(f"✅ Бот {bot_id} ({bot_model.name}) запущен")
            return True
            
        except Exception as e:
            print(f"❌ Ошибка при запуске бота {bot_id}: {e}")
            return False
        finally:
            db.close()
    
    async def _run_polling(self, bot: Bot, dp: Dispatcher, bot_id: int):
        """Запуск polling с обработкой ошибок"""
        try:
            print(f"📡 Polling для бота {bot_id} запущен")
            await dp.start_polling(bot)
        except asyncio.CancelledError:
            print(f"🛑 Polling бота {bot_id} остановлен")
        except Exception as e:
            print(f"❌ Polling бота {bot_id} упал: {e}")
        finally:
            if bot_id in self.active_bots:
                del self.active_bots[bot_id]


def render_text(text: str, user_id: str, bot_id: int, db) -> str:
    """Подставляет переменные {имя} в текст"""
    def replace_var(match):
        var_name = match.group(1)
        variable = db.query(Variable).filter(Variable.bot_id == bot_id, Variable.name == var_name).first()
        if variable:
            user_var = db.query(UserVariable).filter(
                UserVariable.bot_id == bot_id,
                UserVariable.user_id == user_id,
                UserVariable.variable_id == variable.id
            ).first()
            if user_var and user_var.value:
                return user_var.value
            return variable.default_value or f"{{{var_name}}}"
        return match.group(0)
    
    return re.sub(r'\{([^}]+)\}', replace_var, text)


def save_user_variable(user_id: str, bot_id: int, var_name: str, value: str, db):
    """Сохраняет значение переменной пользователя"""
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


# === РЕЕСТР ОБРАБОТЧИКОВ ЭЛЕМЕНТОВ ===

async def handle_text(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка текстового сообщения"""
    data = element.data or {}
    text = render_text(data.get("content", ""), var_cache)
    
    if isinstance(target, CallbackQuery):
        await target.message.answer(text)
    else:
        await target.answer(text)
    return True


async def handle_image(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка изображения"""
    data = element.data or {}
    file_url = data.get("file_url", "")
    file_path = data.get("file_path")
    caption = render_text(data.get("caption", ""), var_cache)
    
    local_path = resolve_file_path(file_url, file_path)
    try:
        if local_path:
            file = FSInputFile(local_path)
            if isinstance(target, CallbackQuery):
                await target.message.answer_photo(photo=file, caption=caption)
            else:
                await target.answer_photo(photo=file, caption=caption)
        elif file_url.startswith("http"):
            if isinstance(target, CallbackQuery):
                await target.message.answer_photo(photo=file_url, caption=caption)
            else:
                await target.answer_photo(photo=file_url, caption=caption)
        else:
            if isinstance(target, CallbackQuery):
                await target.message.answer("⚠️ Изображение недоступно")
            else:
                await target.answer("⚠️ Изображение недоступно")
    except Exception as e:
        logger.error(f"❌ Ошибка отправки изображения: {e}")
    return True


async def handle_file(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка файла"""
    data = element.data or {}
    file_url = data.get("file_url", "")
    file_path = data.get("file_path")
    
    local_path = resolve_file_path(file_url, file_path)
    try:
        if local_path:
            file = FSInputFile(local_path)
            if isinstance(target, CallbackQuery):
                await target.message.answer_document(document=file)
            else:
                await target.answer_document(document=file)
        elif file_url.startswith("http"):
            if isinstance(target, CallbackQuery):
                await target.message.answer_document(document=file_url)
            else:
                await target.answer_document(document=file_url)
    except Exception as e:
        logger.error(f"❌ Ошибка отправки файла: {e}")
    return True


async def handle_button(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка кнопок (меню)"""
    data = element.data or {}
    buttons = data.get('buttons', [])
    message_text = data.get('text', 'Выберите действие:')
    
    if buttons and len(buttons) > 0:
        keyboard_rows = []
        for i, btn in enumerate(buttons):
            btn_text = btn.get('text', f'Кнопка {i+1}')
            btn_type = btn.get('type', 'block')
            
            if btn_type == 'url' and btn.get('url'):
                keyboard_rows.append([InlineKeyboardButton(text=btn_text, url=btn['url'])])
            elif btn_type == 'block' and btn.get('target_block_id'):
                keyboard_rows.append([InlineKeyboardButton(
                    text=btn_text,
                    callback_data=f"btn_menu:{bot_id}:{element.id}:{i}"
                )])
        
        if keyboard_rows:
            keyboard = InlineKeyboardMarkup(inline_keyboard=keyboard_rows)
            if isinstance(target, CallbackQuery):
                await target.message.answer(message_text, reply_markup=keyboard)
            else:
                await target.answer(message_text, reply_markup=keyboard)
        else:
            if isinstance(target, CallbackQuery):
                await target.message.answer(message_text)
            else:
                await target.answer(message_text)
    else:
        # Старый формат: одна кнопка
        target_block_id = data.get('target_block_id')
        btn_text = data.get('text', 'Перейти')
        
        if target_block_id:
            keyboard = InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(
                    text=btn_text,
                    callback_data=f"btn_menu:{bot_id}:{element.id}:0"
                )
            ]])
            if isinstance(target, CallbackQuery):
                await target.message.answer(message_text, reply_markup=keyboard)
            else:
                await target.answer(message_text, reply_markup=keyboard)
        else:
            if isinstance(target, CallbackQuery):
                await target.message.answer(message_text)
            else:
                await target.answer(message_text)
    return True


async def handle_input(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка ожидания ввода от пользователя"""
    from app.models import UserState
    
    data = element.data or {}
    question = render_text(data.get("question", "Введите значение:"), var_cache)
    
    if isinstance(target, CallbackQuery):
        await target.message.answer(question)
    else:
        await target.answer(question)
    
    var_name = data.get("variable", "")
    if var_name:
        user_id = str(target.from_user.id)
        
        # 🔑 Сохраняем состояние в БД вместо глобального словаря
        existing_state = db.query(UserState).filter(
            UserState.bot_id == bot_id,
            UserState.user_id == user_id
        ).first()
        
        if existing_state:
            existing_state.waiting_for = var_name
            existing_state.next_block_id = data.get("next_block_id")
            existing_state.updated_at = datetime.utcnow()
        else:
            new_state = UserState(
                bot_id=bot_id,
                user_id=user_id,
                waiting_for=var_name,
                next_block_id=data.get("next_block_id")
            )
            db.add(new_state)
        
        db.commit()
    
    return False  # Останавливаем выполнение блока (ждем ввод)

async def handle_variable(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка установки переменной"""
    data = element.data or {}
    var_name = data.get("name")
    value = render_text(str(data.get("value", "")), var_cache)
    
    if var_name:
        var_cache.set(var_name, value)
    return True


async def handle_counter(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка счетчика"""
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
        
        if action == "add":
            new_value = current + value
        elif action == "subtract":
            new_value = current - value
        elif action == "set":
            new_value = value
        elif action == "reset":
            new_value = 0
        else:
            new_value = current
        
        var_cache.set(var_name, str(new_value))
        logger.info(f"🔢 Счётчик {var_name}: {current} → {new_value}")
    
    return True


async def handle_condition(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка условного перехода"""
    data = element.data or {}
    var_name = data.get("variable", "")
    operator = data.get("operator", "==")
    compare_value = str(data.get("value", "")).strip()
    
    actual_value = var_cache.get(var_name) or ""
    actual_value = str(actual_value).strip()
    
    result = False
    try:
        if operator == "==":
            try:
                result = float(actual_value) == float(compare_value)
            except ValueError:
                result = actual_value.lower() == compare_value.lower()
        elif operator == "!=":
            try:
                result = float(actual_value) != float(compare_value)
            except ValueError:
                result = actual_value.lower() != compare_value.lower()
        elif operator == ">":
            result = float(actual_value) > float(compare_value)
        elif operator == "<":
            result = float(actual_value) < float(compare_value)
        elif operator == ">=":
            result = float(actual_value) >= float(compare_value)
        elif operator == "<=":
            result = float(actual_value) <= float(compare_value)
        elif operator == "contains":
            result = compare_value.lower() in actual_value.lower()
    except (ValueError, TypeError) as e:
        logger.warning(f"⚠️ Ошибка сравнения в условии: {e}")
        result = False
    
    logger.info(f"🔀 Условие: {var_name} ({actual_value}) {operator} {compare_value} = {result}")
    
    next_block_id = data.get("true_block_id") if result else data.get("false_block_id")
    if next_block_id:
        next_block = db.query(Block).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
        if next_block:
            await execute_block(next_block, target, bot_id, bot, db, depth=depth + 1)
            return False  # 🔑 Останавливаем выполнение текущего блока
    
    return True


async def handle_random(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка случайного выбора"""
    import random
    data = element.data or {}
    options = [opt for opt in data.get("options", []) if opt]
    
    if options:
        chosen_block_id = random.choice(options)
        next_block = db.query(Block).filter(Block.id == chosen_block_id, Block.bot_id == bot_id).first()
        if next_block:
            await execute_block(next_block, target, bot_id, bot, db, depth=depth + 1)
            return False  # 🔑 Останавливаем выполнение текущего блока
    
    return True


async def handle_delay(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка задержки"""
    data = element.data or {}
    seconds = float(data.get("seconds", 1))
    await asyncio.sleep(seconds)
    return True


async def handle_game(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка викторины"""
    data = element.data or {}
    question = render_text(data.get("question", ""), var_cache)
    options = data.get("options", [])
    
    quiz_buttons = []
    for i, option in enumerate(options):
        quiz_buttons.append([InlineKeyboardButton(
            text=option,
            callback_data=f"quiz_answer:{element.block_id}:{i}"
        )])
    
    if isinstance(target, CallbackQuery):
        await target.message.answer(
            question,
            reply_markup=InlineKeyboardMarkup(inline_keyboard=quiz_buttons)
        )
    else:
        await target.answer(
            question,
            reply_markup=InlineKeyboardMarkup(inline_keyboard=quiz_buttons)
        )
    
    return False  # 🔑 Ждем ответ пользователя


async def handle_payment(element: BlockElement, target, bot_id: int, bot: Bot, db: Session, var_cache: VariableCache, depth: int) -> bool:
    """Обработка оплаты (заглушка)"""
    data = element.data or {}
    amount = data.get("amount", 0)
    description = data.get("description", "Оплата")
    
    text = f"💰 {description}\nСумма: {amount} ₽\n\n(Оплата будет подключена позже)"
    
    if isinstance(target, CallbackQuery):
        await target.message.answer(text)
    else:
        await target.answer(text)
    
    return True


# === РЕЕСТР ОБРАБОТЧИКОВ ===
ELEMENT_HANDLERS = {
    "text": handle_text,
    "image": handle_image,
    "file": handle_file,
    "button": handle_button,
    "input": handle_input,
    "variable": handle_variable,
    "counter": handle_counter,
    "condition": handle_condition,
    "random": handle_random,
    "delay": handle_delay,
    "game": handle_game,
    "payment": handle_payment,
}

MAX_DEPTH = 20  # 🔑 Максимальная глубина вложенности блоков

async def execute_block(block: Block, target, bot_id: int, bot: Bot, db: Session, depth: int = 0):
    """Выполняет все элементы блока по порядку"""
    
    # Защита от бесконечной рекурсии
    if depth > MAX_DEPTH:
        logger.error(f"❌ Превышена максимальная глубина вложенности ({MAX_DEPTH}) в боте {bot_id}. Возможна рекурсия.")
        if isinstance(target, CallbackQuery):
            await target.message.answer("⚠️ Ошибка: слишком много переходов. Проверьте логику бота.")
        else:
            await target.answer("⚠️ Ошибка: слишком много переходов. Проверьте логику бота.")
        return
    
    user_id = str(target.from_user.id)
    var_cache = VariableCache(db, bot_id, user_id)
    elements = sorted(block.elements, key=lambda e: e.sort_order)
    
    for element in elements:
        # Получаем обработчик для этого типа элемента
        handler = ELEMENT_HANDLERS.get(element.element_type)
        
        if handler:
            # Вызываем обработчик и проверяем, нужно ли продолжать
            should_continue = await handler(element, target, bot_id, bot, db, var_cache, depth)
            
            if not should_continue:
                # Обработчик вернул False — останавливаем выполнение блока
                # (например, для input, condition с переходом, random и т.д.)
                break
        else:
            logger.warning(f"⚠️ Неизвестный тип элемента: {element.element_type}")
def create_block_router(bot_id: int) -> Router:
    """Создаёт роутер для бота на основе блоков"""
    router = Router()
    
    async def save_event(user_id: int, event_type: str, data: dict = None):
        db = SessionLocal()
        try:
            event = Event(bot_id=bot_id, user_id=str(user_id), event_type=event_type, data=data or {})
            db.add(event)
            db.commit()
        except Exception as e:
            print(f"❌ Ошибка события: {e}")
        finally:
            db.close()
    
    @router.message(CommandStart())
    async def start_handler(message: Message):
        await save_event(message.from_user.id, "start")
        
        db = SessionLocal()
        try:
            start_block = db.query(Block).filter(
                Block.bot_id == bot_id,
                Block.is_start == True
            ).first()
            
            if not start_block:
                start_block = db.query(Block).filter(Block.bot_id == bot_id).first()
            
            if start_block:
                bot_instance = message.bot
                await execute_block(start_block, message, bot_id, bot_instance, db)
            else:
                await message.answer("Бот не настроен. Создайте блоки в конструкторе.")
        finally:
            db.close()
    
    @router.callback_query(F.data.startswith("btn_menu:"))
    async def btn_menu_handler(callback: CallbackQuery):
        """Обработка нажатия на кнопку меню"""
        try:
            # Формат: btn_menu:{bot_id}:{element_id}:{button_index}
            parts = callback.data.split(":")
            if len(parts) != 4:
                await callback.answer("❌ Ошибка формата кнопки", show_alert=True)
                return
            
            _, target_bot_id, element_id, button_idx = parts
            target_bot_id = int(target_bot_id)
            element_id = int(element_id)
            button_idx = int(button_idx)
            
            # Проверяем, что callback относится к этому боту
            if target_bot_id != bot_id:
                await callback.answer("❌ Ошибка: кнопка от другого бота", show_alert=True)
                return
            
            await save_event(callback.from_user.id, "button_click", {
                "element_id": element_id, 
                "button_idx": button_idx
            })
            
            db = SessionLocal()
            try:
                # Находим элемент кнопки
                element = db.query(BlockElement).filter(
                    BlockElement.id == element_id,
                    BlockElement.block.has(bot_id=bot_id)  # Защита: элемент принадлежит нашему боту
                ).first()
                
                if not element:
                    await callback.answer("❌ Кнопка не найдена", show_alert=True)
                    return
                
                data = element.data or {}
                buttons = data.get("buttons", [])
                
                # Если есть новый формат с массивом кнопок
                if buttons and button_idx < len(buttons):
                    btn = buttons[button_idx]
                    target_block_id = btn.get("target_block_id")
                    
                    if target_block_id:
                        target_block = db.query(Block).filter(
                            Block.id == target_block_id, 
                            Block.bot_id == bot_id
                        ).first()
                        
                        if target_block:
                            await callback.answer()  # Убираем "часики" в Telegram
                            await execute_block(target_block, callback, bot_id, callback.bot, db)
                            return
                
                # Старый формат (одна кнопка)
                target_block_id = data.get("target_block_id")
                if target_block_id:
                    target_block = db.query(Block).filter(
                        Block.id == target_block_id, 
                        Block.bot_id == bot_id
                    ).first()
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
            block = db.query(Block).filter(Block.id == block_id, Block.bot_id == bot_id).first()
            if block:
                await execute_block(block, callback, bot_id, callback.bot, db)
            await callback.answer()
        finally:
            db.close()
    
    @router.callback_query(F.data.startswith("quiz_answer:"))
    async def quiz_handler(callback: CallbackQuery):
        parts = callback.data.split(":")
        block_id = int(parts[1])
        answer_idx = int(parts[2])
        
        await save_event(callback.from_user.id, "quiz_answer", {"block_id": block_id, "answer": answer_idx})
        
        db = SessionLocal()
        try:
            block = db.query(Block).filter(Block.id == block_id).first()
            game_element = None
            for el in block.elements:
                if el.element_type == "game":
                    game_element = el
                    break
            
            if game_element:
                data = game_element.data or {}
                correct = data.get("correct_answer")
                options = data.get("options", [])
                
                if correct is not None and answer_idx == correct:
                    await callback.answer("✅ Правильно!", show_alert=True)
                else:
                    correct_text = options[correct] if correct is not None and correct < len(options) else "?"
                    await callback.answer(f"❌ Неправильно. Верно: {correct_text}", show_alert=True)
                
                # Переход на следующий блок, если указан
                next_block_id = data.get("next_block_id")
                if next_block_id:
                    next_block = db.query(Block).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
                    if next_block:
                        await execute_block(next_block, callback, bot_id, callback.bot, db)
        finally:
            db.close()
    
    @router.message()



@router.message()
async def text_input_handler(message: Message):
    """Обработка текстового ввода и команд"""
    from app.models import UserState
    
    user_id = str(message.from_user.id)
    user_text = message.text.strip()

    db = SessionLocal()
    try:
        # 🔑 Проверяем состояние в БД
        state = db.query(UserState).filter(
            UserState.bot_id == bot_id,
            UserState.user_id == user_id
        ).first()
        
        if state and state.waiting_for:
            var_name = state.waiting_for
            
            # Сохраняем переменную
            save_user_variable(user_id, bot_id, var_name, message.text, db)
            await save_event(message.from_user.id, "input_received", {"variable": var_name, "value": message.text})

            next_block_id = state.next_block_id
            
            # 🔑 Удаляем состояние из БД
            db.delete(state)
            db.commit()

            if next_block_id:
                next_block = db.query(Block).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
                if next_block:
                    await execute_block(next_block, message, bot_id, message.bot, db)
            else:
                await message.answer("Спасибо! ✅")
            return
        

bot_manager = BotManager()