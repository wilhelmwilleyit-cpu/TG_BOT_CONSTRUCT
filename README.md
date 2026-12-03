# 📚 Техническая документация проекта Bot Platform

## 1. Общее описание

**Bot Platform** — это SaaS-платформа для создания Telegram-ботов без программирования. Пользователи могут визуально проектировать логику бота через конструктор блоков, запускать его в облаке и управлять через веб-интерфейс.

### Ключевые возможности
- 🎨 Визуальный конструктор с drag-and-drop блоками
- 🤖 Автоматический запуск и остановка ботов
- 💾 Система переменных (глобальные и пользовательские)
- 🔀 Условная логика, циклы, случайные переходы
- 🛒 Поддержка магазинов и платежей (в разработке)
- 🎲 Игровые механики: викторины, угадайки, счётчики
- 🌓 Тёмная и светлая темы

---

## 2. Архитектура системы

```
┌─────────────────────────────────────────────────────────┐
│                     FRONTEND (Next.js 16)               │
│  ┌──────────┐  ┌──────────────┐  ┌────────────────┐     │
│  │ Landing  │  │  Dashboard   │  │  Builder       │     │
│  │  Page    │  │  (список     │  │  (React Flow,  │     │
│  │          │  │   ботов)     │  │   конструктор) │     │
│  └──────────┘  └──────────────┘  └────────────────┘     │
│         ↓              ↓                  ↓             │
│         └──────────────┼──────────────────┘             │
│                        │ REST API (Axios)               │
└────────────────────────┼────────────────────────────────┘
                         │
                         ↓
┌─────────────────────────────────────────────────────────┐
│              BACKEND (FastAPI + Python 3.14)            │
│  ┌──────────┐  ┌──────────────┐  ┌────────────────┐     │
│  │  Auth    │  │    Bots      │  │   Blocks       │     │
│  │ (users)  │  │ (CRUD, start)│  │ (элементы,     │     │
│  │          │  │              │  │  переменные)   │     │ 
│  └──────────┘  └──────────────┘  └────────────────┘     │
│         ↓              ↓                  ↓             │
│                    BotManager (asyncio)                 │
│                         ↓                               │
│                   aiogram (polling)                     │
│                         ↓                               │
│                  Telegram Bot API                       │
└─────────────────────────────────────────────────────────┘
                         │
                         ↓
                  ┌─────────────┐
                  │  SQLite DB  │
                  └─────────────┘
```

### Стек технологий

**Frontend:**
- Next.js 16 (App Router, Turbopack)
- React 19
- TypeScript
- Tailwind CSS v4
- React Flow (визуализация графов)
- Axios (HTTP-клиент)
- Lucide React (иконки)

**Backend:**
- Python 3.14
- FastAPI
- SQLAlchemy ORM
- aiogram 3 (Telegram Bot API)
- SQLite (файловая БД)
- bcrypt (хеширование паролей)
- python-jose (JWT токены)
- uvicorn (ASGI сервер)

---

## 3. Структура проекта

```
platform/
├── backend/
│   ├── app/
│   │   ├── main.py              # Точка входа, lifespan
│   │   ├── config.py            # Настройки (секреты, БД)
│   │   ├── database.py          # Подключение к SQLite
│   │   ├── models.py            # SQLAlchemy модели
│   │   ├── schemas.py           # Pydantic схемы
│   │   ├── auth.py              # Хеширование, JWT, get_current_user
│   │   ├── bot_runner.py        # BotManager + обработчики команд
│   │   └── routers/
│   │       ├── users.py         # Регистрация/вход
│   │       ├── bots.py          # CRUD ботов, старт/стоп
│   │       ├── blocks.py        # Блоки, элементы, переменные
│   │       └── nodes.py         # Загрузка файлов
│   ├── uploads/                 # Файлы (картинки, документы)
│   └── platform.db              # SQLite база
│
└── frontend/
    ├── app/
    │   ├── page.tsx             # Лендинг
    │   ├── layout.tsx           # Root layout с Providers
    │   ├── globals.css          # Глобальные стили + Tailwind v4
    │   ├── dashboard/
    │   │   ├── page.tsx         # Список ботов
    │   │   └── bot/[id]/
    │   │       └── builder/
    │   │           └── page.tsx # Конструктор
    │   └── ...
    ├── components/
    │   ├── Providers.tsx        # Контейнер для провайдеров
    │   ├── AuthModal.tsx        # Модалка входа/регистрации
    │   ├── ElementEditor.tsx    # Редактор элементов
    │   └── builder/
    │       └── BlockNode.tsx    # Компонент блока для React Flow
    ├── contexts/
    │   └── ThemeContext.tsx     # Управление темой
    └── lib/
        └── api.ts               # API клиенты (botsAPI, blocksAPI)
```

---

## 4. База данных

### 4.1. Основные модели

```
Users
├── id (PK)
├── email (unique)
└── hashed_password

Bots
├── id (PK)
├── owner_id (FK → Users)
├── name
├── telegram_bot_token
├── is_running (bool)
└── created_at

Blocks
├── id (PK)
├── bot_id (FK → Bots)
├── title
├── is_start (bool) — стартовый блок бота
├── position (JSON {x, y})
└── sort_order

BlockElements
├── id (PK)
├── block_id (FK → Blocks)
├── element_type (enum: text, button, condition, etc.)
├── data (JSON — параметры элемента)
└── sort_order

BlockLinks
├── id (PK)
├── source_block_id (FK)
├── target_block_id (FK)
└── source_element_id (FK, nullable)

Variables
├── id (PK)
├── bot_id (FK)
├── name
└── default_value

UserVariables
├── id (PK)
├── user_id (Telegram user id)
├── variable_id (FK → Variables)
└── value
```

### 4.2. Связи

```
Users 1───N Bots 1───N Blocks 1───N BlockElements
                           │
                           └──N── BlockLinks (кнопки → блоки)

Bots 1───N Variables 1───N UserVariables
                                │
                                └── (key: user_id + variable_id)
```

### 4.3. Формат `data` для элементов

Каждый элемент хранит параметры в JSON-поле `data`:

```json
// text
{"content": "Привет, мир!"}

// button  
{"text": "Купить", "target_block_id": 5}

// condition
{"variable": "оплачено", "operator": "eq", "value": "1",
 "true_block_id": 10, "false_block_id": 11}

// variable
{"name": "возраст", "action": "set", "value": "25"}

// counter
{"variable": "счёт", "action": "increment", "amount": 1}
```

---

## 5. API Endpoints

### 5.1. Авторизация (`/users`)

| Метод | URL | Описание |
|-------|-----|----------|
| POST | `/users/register` | Регистрация (email + password) |
| POST | `/users/login` | Вход, возвращает JWT |

### 5.2. Боты (`/bots`)

| Метод | URL | Описание |
|-------|-----|----------|
| GET | `/bots/` | Список ботов пользователя |
| POST | `/bots/` | Создать бота |
| GET | `/bots/{id}` | Получить бота |
| DELETE | `/bots/{id}` | Удалить бота |
| POST | `/bots/{id}/start` | Запустить бота |
| POST | `/bots/{id}/stop` | Остановить бота |

### 5.3. Блоки (`/blocks`)

| Метод | URL | Описание |
|-------|-----|----------|
| GET | `/blocks/bots/{bot_id}` | Все блоки бота |
| POST | `/blocks/bots/{bot_id}` | Создать блок |
| PUT | `/blocks/{id}` | Обновить (позиция, title) |
| DELETE | `/blocks/{id}` | Удалить блок |
| POST | `/blocks/{id}/elements` | Добавить элемент |
| PUT | `/blocks/elements/{id}` | Обновить элемент |
| DELETE | `/blocks/elements/{id}` | Удалить элемент |
| GET | `/blocks/bots/{bot_id}/variables` | Все переменные |
| POST | `/blocks/bots/{bot_id}/variables` | Создать переменную |
| DELETE | `/blocks/variables/{id}` | Удалить переменную |

### 5.4. Файлы (`/nodes`)

| Метод | URL | Описание |
|-------|-----|----------|
| POST | `/nodes/bots/{id}/files` | Загрузить файл |
| GET | `/nodes/bots/{id}/files` | Список файлов |

**Статика:** `/files/{filename}` — публичный доступ к файлам.

---

## 6. Движок ботов (BotManager)

### 6.1. Жизненный цикл

```
1. Старт приложения
   └── lifespan() в main.py
       └── bot_manager.start_all()
           └── Для каждого бота с is_running=True
               └── start_bot(bot_id)

2. Пользователь нажал "Запустить"
   └── POST /bots/{id}/start
       └── bot_manager.start_bot(bot_id)

3. Внутри start_bot():
   ├── Создаётся aiogram.Bot
   ├── Создаётся Dispatcher
   ├── Вызывается create_block_router(bot_id)
   │   └── Возвращает Router с хендлерами /start, callback и т.д.
   ├── dp.include_router(router)
   ├── Создаётся asyncio.Task для polling
   └── Запись в active_bots[bot_id]

4. Пользователь нажал "Остановить"
   └── POST /bots/{id}/stop
       └── bot_manager.stop_bot(bot_id)
           ├── Отмена task
           ├── Закрытие session
           └── Обновление is_running = False
```

### 6.2. Обработка команд пользователя

Когда пользователь Telegram отправляет `/start`:

```
1. Aiogram получает update
2. Срабатывает хендлер /start
3. Хендлер находит is_start блок бота
4. Вызывается execute_block(block_id, user_id)
5. execute_block:
   ├── Берёт все элементы блока (по sort_order)
   ├── Для каждого элемента:
   │   ├── text → bot.send_message()
   │   ├── image → bot.send_photo()
   │   ├── button → добавляет в inline_keyboard
   │   ├── condition → проверяет UserVariable
   │   │   └── Переходит в true/false блок
   │   ├── variable → обновляет UserVariable
   │   └── ...
   └── Если был переход — рекурсивно вызывает execute_block()
```

### 6.3. Обработка callback'ов (кнопки)

```
1. Пользователь нажал inline кнопку
2. Срабатывает callback хендлер
3. Парсится callback_data: "block:{block_id}:btn:{element_id}"
4. Читается target_block_id из элемента
5. Выполняется execute_block(target_block_id, user_id)
```

---

## 7. Система переменных

### 7.1. Два уровня переменных

| Уровень | Хранение | Доступ |
|---------|----------|--------|
| Глобальная | `Variables` | Определяет имя и значение по умолчанию |
| Пользовательская | `UserVariables` | Хранит значение конкретного юзера |

### 7.2. Логика чтения/записи

```python
def get_user_variable(user_id, variable_name, bot_id):
    # 1. Ищем Variable по имени
    var = db.query(Variable).filter(
        Variable.name == variable_name,
        Variable.bot_id == bot_id
    ).first()
    
    if not var:
        return None
    
    # 2. Ищем значение для этого юзера
    uv = db.query(UserVariable).filter(
        UserVariable.user_id == user_id,
        UserVariable.variable_id == var.id
    ).first()
    
    # 3. Если нет — возвращаем default
    if not uv:
        return var.default_value
    
    return uv.value
```

### 7.3. Операции с переменными

- `set` — установить значение
- `increment` / `decrement` — изменить счётчик
- `append` — добавить к строке
- `get` — прочитать и показать пользователю

В текстах сообщений поддерживается интерполяция:
```
"Привет, {имя}! Твой счёт: {счёт}"
```

---

## 8. Типы элементов

| Тип | Иконка | Назначение |
|-----|--------|------------|
| `command` | ⌨️ | Обработка команд (напр. /help) |
| `post` | 📰 | Отложенная публикация |
| `text` | 📝 | Текстовое сообщение |
| `image` | 🖼 | Отправка изображения |
| `file` | 📎 | Отправка файла |
| `button` | 🔘 | Inline кнопка с переходом |
| `input` | ⌨️ | Ожидание ввода от юзера |
| `variable` | 💾 | Установка/чтение переменной |
| `counter` | 🔢 | Изменение счётчика |
| `condition` | 🔀 | Условный переход |
| `random` | 🎲 | Случайный выбор блока |
| `payment` | 💰 | Создание платежа |
| `game` | 🎮 | Игровая механика (викторина) |
| `delay` | ⏱ | Пауза между действиями |

---

## 9. Фронтенд: конструктор

### 9.1. React Flow

Используется для визуализации графа переходов между блоками.

**Ключевые компоненты:**
- `nodes` — блоки (кастомный тип `BlockNode`)
- `edges` — связи между блоками (создаются из `button` элементов)
- `nodeTypes` — регистрация кастомных компонентов
- `onInit` — сохранение инстанса для центрирования

### 9.2. Поток данных в конструкторе

```
1. Загрузка страницы
   └── loadData()
       ├── botsAPI.get(botId)
       ├── blocksAPI.getBlocks(botId)
       └── blocksAPI.getVariables(botId)

2. buildGraph()
   └── Преобразует блоки в nodes/edges для React Flow

3. Пользователь перетаскивает блок
   └── handleNodeDragStop()
       └── blocksAPI.updateBlock() — сохраняет позицию

4. Пользователь кликает по блоку
   └── selectedBlock = block
   └── Открывается панель слева со списком элементов

5. Пользователь добавляет элемент
   └── addElement()
       ├── blocksAPI.addElement()
       └── loadData() — обновление

6. Пользователь редактирует элемент
   └── Открывается ElementEditor (модалка)
   └── saveElement()
       └── blocksAPI.updateElement()
```

### 9.3. Управление состоянием

- `useState` — локальное состояние компонентов
- `useParams` — ID бота из URL
- `useTheme` — глобальная тема через Context
- `localStorage` — JWT токен и сохранённая тема

---

## 10. Авторизация

### 10.1. Поток входа

```
1. Пользователь открывает лендинг (/)
2. Нажимает "Начать бесплатно"
3. Открывается AuthModal (режим register)
4. Вводит email + password
5. Отправляется POST /users/register
6. Сразу после — POST /users/login
7. Полученный access_token сохраняется в localStorage
8. Редирект на /dashboard

Для входа:
1. POST /users/login → token
2. Все последующие запросы идут с заголовком:
   Authorization: Bearer <token>
```

### 10.2. Middleware и защита роутов

Бэкенд использует зависимость `get_current_user`:

```python
async def get_current_user(token, db):
    # 1. Декодируем JWT
    payload = jwt.decode(token, secret_key)
    email = payload.get("sub")
    
    # 2. Ищем юзера в БД
    user = db.query(User).filter(User.email == email).first()
    
    # 3. Возвращаем или 401
    return user
```

---

## 11. Темная тема

Реализована через:
- `ThemeContext` — React Context с состоянием `light/dark`
- Tailwind класс `dark` на `<html>`
- Настройка `@custom-variant dark` в `globals.css`
- Сохранение выбора в `localStorage`

**Принцип работы:**
```jsx
<button className="bg-white dark:bg-gray-800">
// При <html class="dark"> применится dark:bg-gray-800
```

---

## 12. Запуск проекта

### Backend
```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev  # http://localhost:3000
```

### Переменные окружения (.env)
```
SECRET_KEY=your-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440
DATABASE_URL=sqlite:///./platform.db
UPLOAD_DIR=uploads
```

---

## 13. Возможные улучшения

### Высокий приоритет
- 🔐 **Шифрование токенов ботов** в БД (сейчас plain text)
- 📊 **Аналитика и метрики** (пользователи, переходы, конверсии)
- 🛒 **Корзина и оформление заказов** для магазинов
- 📤 **Экспорт/импорт ботов** в JSON

### Средний приоритет
- ⏱ **Отложенные сообщения** (scheduled tasks)
- 🎨 **Кастомные шаблоны** ботов по категориям
- 📱 **PWA** для мобильных устройств
- 🌐 **Мультиязычность** интерфейса

### Низкий приоритет
- 💬 **Интеграция с WhatsApp/VK** через единый API
- 🤖 **AI-генерация сценариев** (подсказки от GPT)
- 📧 **Email-уведомления** о событиях
- 🔄 **Webhook режим** вместо polling

---

## 14. Известные проблемы и их решения

| Проблема | Причина | Решение |
|----------|---------|---------|
| `TelegramConflictError` | Несколько polling на один токен | `UPDATE bots SET is_running = 0` + остановка процессов |
| CORS ошибка при 500 | Бэкенд падает до отправки заголовков | Исправить импорт моделей |
| `useTheme must be used within ThemeProvider` | SSR рендер до монтирования | Обернуть в клиентский `Providers` |
| Блоки далеко друг от друга | Случайная генерация позиций | Вычисление позиции относительно последнего блока |

---

## 15. Контакты и поддержка

Для вопросов по разработке:
- GitHub репозиторий: `platform/`
- Документация FastAPI: `http://localhost:8000/docs` (Swagger UI)
- Логи бэкенда: терминал с `uvicorn`
- Логи фронтенда: DevTools → Console + Network

---

**Версия документа:** 1.0  
**Дата обновления:** Сентябрь 2026  
**Автор:** Bot Platform Team