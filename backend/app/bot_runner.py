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


async def execute_block(block: Block, target, bot_id: int, bot: Bot, db):
    """Выполняет все элементы блока по порядку"""
    global user_states
    
    elements = sorted(block.elements, key=lambda e: e.sort_order)
    keyboard_buttons = []
    
    for element in elements:
        data = element.data or {}
        user_id = str(target.from_user.id)
        
        # === ТЕКСТ ===
        if element.element_type == "text":
            text = render_text(data.get("content", ""), user_id, bot_id, db)
            if isinstance(target, CallbackQuery):
                await target.message.answer(text)
            else:
                await target.answer(text)
        # === ПОСТ (картинка + текст в одном сообщении) ===
        elif element.element_type == "post":
            image_url = data.get("image_url", "")
            image_path = data.get("file_path")
            title = render_text(data.get("title", ""), user_id, bot_id, db)
            description = render_text(data.get("description", ""), user_id, bot_id, db)
            button_text = data.get("button_text", "")
            target_block_id = data.get("target_block_id")
            
            # Формируем подпись
            caption = ""
            if title:
                caption += f"<b>{title}</b>\n\n"
            if description:
                caption += description
            
            # Формируем клавиатуру, если есть кнопка
            keyboard = None
            if button_text and target_block_id:
                keyboard = InlineKeyboardMarkup(inline_keyboard=[
                    [InlineKeyboardButton(text=button_text, callback_data=f"goto_block:{target_block_id}")]
                ])
            
            local_path = resolve_file_path(image_url, image_path)
            
            try:
                if local_path:
                    file = FSInputFile(local_path)
                    if isinstance(target, CallbackQuery):
                        await target.message.answer_photo(photo=file, caption=caption, reply_markup=keyboard, parse_mode="HTML")
                    else:
                        await target.answer_photo(photo=file, caption=caption, reply_markup=keyboard, parse_mode="HTML")
                elif image_url.startswith("http"):
                    if isinstance(target, CallbackQuery):
                        await target.message.answer_photo(photo=image_url, caption=caption, reply_markup=keyboard, parse_mode="HTML")
                    else:
                        await target.answer_photo(photo=image_url, caption=caption, reply_markup=keyboard, parse_mode="HTML")
                else:
                    # Если нет картинки — отправляем как обычный текст
                    if isinstance(target, CallbackQuery):
                        await target.message.answer(caption, reply_markup=keyboard, parse_mode="HTML")
                    else:
                        await target.answer(caption, reply_markup=keyboard, parse_mode="HTML")
            except Exception as e:
                print(f"❌ Ошибка отправки поста: {e}")
        # === ИЗОБРАЖЕНИЕ ===
        # === ИЗОБРАЖЕНИЕ ===
        # === ИЗОБРАЖЕНИЕ ===
        elif element.element_type == "image":
            file_url = data.get("file_url", "")
            file_path = data.get("file_path")
            caption = render_text(data.get("caption", ""), user_id, bot_id, db)
            
            local_path = resolve_file_path(file_url, file_path)
            
            try:
                if local_path:
                    print(f"📷 Отправка файла: {local_path}")
                    file = FSInputFile(local_path)
                    if isinstance(target, CallbackQuery):
                        await target.message.answer_photo(photo=file, caption=caption)
                    else:
                        await target.answer_photo(photo=file, caption=caption)
                elif file_url.startswith("http"):
                    print(f"🌐 Отправка по URL: {file_url}")
                    if isinstance(target, CallbackQuery):
                        await target.message.answer_photo(photo=file_url, caption=caption)
                    else:
                        await target.answer_photo(photo=file_url, caption=caption)
                else:
                    print(f"⚠️ Файл не найден (url={file_url}, path={file_path})")
                    if isinstance(target, CallbackQuery):
                        await target.message.answer("⚠️ Изображение недоступно")
                    else:
                        await target.answer("⚠️ Изображение недоступно")
            except Exception as e:
                print(f"❌ Ошибка отправки изображения: {e}")
        # === ФАЙЛ ===
        # === ФАЙЛ ===
        elif element.element_type == "file":
            file_url = data.get("file_url", "")
            file_path = data.get("file_path")
            
            local_path = resolve_file_path(file_url, file_path)
            
            try:
                if local_path:
                    print(f"📎 Отправка файла: {local_path}")
                    file = FSInputFile(local_path)
                    if isinstance(target, CallbackQuery):
                        await target.message.answer_document(document=file)
                    else:
                        await target.answer_document(document=file)
                elif file_url.startswith("http"):
                    print(f"🌐 Отправка файла по URL: {file_url}")
                    if isinstance(target, CallbackQuery):
                        await target.message.answer_document(document=file_url)
                    else:
                        await target.answer_document(document=file_url)
                else:
                    print(f"⚠️ Файл не найден (url={file_url}, path={file_path})")
            except Exception as e:
                print(f"❌ Ошибка отправки файла: {e}")
       
        
        # === КНОПКА (меню из нескольких кнопок) ===
        elif element.element_type == 'button':
            buttons = data.get('buttons', [])
            message_text = data.get('text', 'Выберите действие:')
            
            if buttons and len(buttons) > 0:
                # НОВЫЙ ФОРМАТ: меню из нескольких кнопок
                keyboard_rows = []
                
                for i, btn in enumerate(buttons):
                    btn_text = btn.get('text', f'Кнопка {i + 1}')
                    btn_type = btn.get('type', 'block')
                    
                    if btn_type == 'url' and btn.get('url'):
                        # Кнопка-ссылка
                        keyboard_rows.append([
                            InlineKeyboardButton(text=btn_text, url=btn['url'])
                        ])
                    elif btn_type == 'block' and btn.get('target_block_id'):
                        # Кнопка-переход на блок
                        keyboard_rows.append([
                            InlineKeyboardButton(
                                text=btn_text,
                                callback_data=f"btn_menu:{bot_id}:{element.id}:{i}"
                            )
                        ])
                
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
                # СТАРЫЙ ФОРМАТ: одна кнопка (для совместимости)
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
        elif element.element_type == "input":
            question = render_text(data.get("question", "Введите значение:"), user_id, bot_id, db)
            if isinstance(target, CallbackQuery):
                await target.message.answer(question)
            else:
                await target.answer(question)
            
            # Запоминаем, что ждём ввод
            var_name = data.get("variable", "")
            if var_name:
                user_states[user_id] = {
                    "bot_id": bot_id,
                    "waiting_for": var_name,
                    "next_block_id": data.get("next_block_id"),
                }
            return  # Ждём ответ пользователя
        
        # === ПЕРЕМЕННАЯ ===
        elif element.element_type == "variable":
            var_name = data.get("name")
            value = render_text(str(data.get("value", "")), user_id, bot_id, db)
            if var_name:
                save_user_variable(user_id, bot_id, var_name, value, db)
        # === СЧЁТЧИК ===
        elif element.element_type == "counter":
            var_name = data.get("variable", "")
            action = data.get("action", "add")
            value = float(data.get("value", 1))
            
            if var_name:
                # Получаем текущее значение
                variable = db.query(Variable).filter(Variable.bot_id == bot_id, Variable.name == var_name).first()
                current = 0
                if variable:
                    user_var = db.query(UserVariable).filter(
                        UserVariable.bot_id == bot_id,
                        UserVariable.user_id == user_id,
                        UserVariable.variable_id == variable.id
                    ).first()
                    try:
                        current = float(user_var.value) if user_var and user_var.value else 0
                    except ValueError:
                        current = 0
                
                # Применяем действие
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
                
                save_user_variable(user_id, bot_id, var_name, str(new_value), db)
                print(f"🔢 Счётчик {var_name}: {current} → {new_value}")

        # === СЛУЧАЙНЫЙ ВЫБОР ===
        elif element.element_type == "random":
            import random
            options = [opt for opt in data.get("options", []) if opt]
            if options:
                chosen_block_id = random.choice(options)
                next_block = db.query(Block).filter(Block.id == chosen_block_id, Block.bot_id == bot_id).first()
                if next_block:
                    await execute_block(next_block, target, bot_id, bot, db)
                    return
        # === УСЛОВИЕ ===
        elif element.element_type == "condition":
                    var_name = data.get("variable", "")
                    operator = data.get("operator", "==")
                    compare_value = data.get("value", "")
                    
                    variable = db.query(Variable).filter(Variable.bot_id == bot_id, Variable.name == var_name).first()
                    actual_value = ""
                    if variable:
                        user_var = db.query(UserVariable).filter(
                            UserVariable.bot_id == bot_id,
                            UserVariable.user_id == user_id,
                            UserVariable.variable_id == variable.id
                        ).first()
                        actual_value = user_var.value if user_var else (variable.default_value or "")
                    
                    result = False
                    try:
                        if operator == "==":
                            result = str(actual_value) == str(compare_value)
                        elif operator == "!=":
                            result = str(actual_value) != str(compare_value)
                        elif operator == ">":
                            result = float(actual_value) > float(compare_value)
                        elif operator == "<":
                            result = float(actual_value) < float(compare_value)
                        elif operator == "contains":
                            result = str(compare_value) in str(actual_value)
                    except (ValueError, TypeError):
                        result = False
                    
                    print(f"🔀 Условие: {var_name} ({actual_value}) {operator} {compare_value} = {result}")
                    
                    next_block_id = data.get("true_block_id") if result else data.get("false_block_id")
                    if next_block_id:
                        next_block = db.query(Block).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
                        if next_block:
                            await execute_block(next_block, target, bot_id, bot, db)
                            return  # Останавливаем выполнение текущего блока
        # === ЗАДЕРЖКА ===
        elif element.element_type == "delay":
            seconds = float(data.get("seconds", 1))
            await asyncio.sleep(seconds)
        
        # === ВИКТОРИНА ===
        elif element.element_type == "game":
            question = render_text(data.get("question", ""), user_id, bot_id, db)
            options = data.get("options", [])
            
            quiz_buttons = []
            for i, option in enumerate(options):
                quiz_buttons.append([InlineKeyboardButton(
                    text=option,
                    callback_data=f"quiz_answer:{block.id}:{i}"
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
            return  # Ждём ответ
        
        # === ОПЛАТА (заглушка) ===
        elif element.element_type == "payment":
            amount = data.get("amount", 0)
            description = data.get("description", "Оплата")
            text = f"💰 {description}\nСумма: {amount} ₽\n\n(Оплата будет подключена позже)"
            if isinstance(target, CallbackQuery):
                await target.message.answer(text)
            else:
                await target.answer(text)
    
    # Отправляем собранную клавиатуру, если есть кнопки
    if keyboard_buttons:
        markup = InlineKeyboardMarkup(inline_keyboard=keyboard_buttons)
        if isinstance(target, CallbackQuery):
            await target.message.answer("Выбери действие:", reply_markup=markup)
        else:
            await target.answer("Выбери действие:", reply_markup=markup)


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
    async def text_input_handler(message: Message):
        """Обработка текстового ввода и команд"""
        user_id = str(message.from_user.id)
        user_text = message.text.strip()
        state = user_states.get(user_id)
        
        db = SessionLocal()
        try:
            # Сначала проверяем, есть ли состояние ожидания ввода
            if state and state.get("bot_id") == bot_id and state.get("waiting_for"):
                var_name = state.get("waiting_for")
                if var_name:
                    save_user_variable(user_id, bot_id, var_name, message.text, db)
                    await save_event(message.from_user.id, "input_received", {"variable": var_name, "value": message.text})
                
                next_block_id = state.get("next_block_id")
                del user_states[user_id]
                
                if next_block_id:
                    next_block = db.query(Block).filter(Block.id == next_block_id, Block.bot_id == bot_id).first()
                    if next_block:
                        await execute_block(next_block, message, bot_id, message.bot, db)
                else:
                    await message.answer("Спасибо! ✅")
                return
            
            # Проверяем команды и триггеры
            # Ищем элементы command во всех блоках бота
            all_blocks = db.query(Block).filter(Block.bot_id == bot_id).all()
            for block in all_blocks:
                for element in block.elements:
                    if element.element_type == "command":
                        data = element.data or {}
                        trigger = data.get("trigger", "").strip()
                        
                        if not trigger:
                            continue
                        
                        # Проверяем совпадение (без учёта регистра для текстовых команд)
                        matches = False
                        if trigger.startswith("/"):
                            # Команды чувствительны к регистру
                            matches = user_text == trigger
                        else:
                            # Текстовые триггеры без учёта регистра
                            matches = user_text.lower() == trigger.lower()
                        
                        if matches:
                            print(f"⌨️ Команда '{trigger}' → блок {block.id}")
                            await save_event(message.from_user.id, "command", {"trigger": trigger})
                            
                            target_block_id = data.get("target_block_id")
                            if target_block_id:
                                target_block = db.query(Block).filter(Block.id == target_block_id, Block.bot_id == bot_id).first()
                                if target_block:
                                    await execute_block(target_block, message, bot_id, message.bot, db)
                            else:
                                # Если блок не указан — выполняем текущий блок
                                await execute_block(block, message, bot_id, message.bot, db)
                            return
            
            # Если ничего не нашли — отвечаем стандартно
            await message.answer("Не понимаю команду. Напишите /start для начала.")
        finally:
            db.close()
    return router
user_states: Dict[str, dict] = {}
bot_manager = BotManager()