'use client';

import { useState } from 'react';
import { X, Save, Plus } from 'lucide-react';
import { blocksAPI } from '@/lib/api';

interface Props {
  element: any;
  blocks: any[];
  variables: any[];
  botId: number;
  onSave: (data: any) => void;
  onClose: () => void;
  onVariableCreated?: () => void;
}

export default function ElementEditor({ element, blocks, variables, botId, onSave, onClose, onVariableCreated }: Props) {
  const type = element.element_type;
  const initial = element.data || {};
  const [form, setForm] = useState<any>({ ...initial });
  const [uploading, setUploading] = useState(false);

const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files?.[0];
  if (!file) return;
  
  setUploading(true);
  try {
    const result = await blocksAPI.uploadFile(botId, file);
    update('file_url', result.url);
    update('file_path', result.file_path);
  } catch (err) {
    alert('Ошибка загрузки файла');
  } finally {
    setUploading(false);
  }
};
  const [newVarName, setNewVarName] = useState('');
  const [creatingVar, setCreatingVar] = useState(false);

  const update = (key: string, value: any) => setForm({ ...form, [key]: value });
  // Управление кнопками меню
const addMenuButton = () => {
  const buttons = Array.isArray(form.buttons) ? [...form.buttons] : [];
  buttons.push({ text: '', type: 'block', target_block_id: null, url: '' });
  update('buttons', buttons);
};

const updateMenuButton = (index: number, field: string, value: any) => {
  const buttons = [...(form.buttons || [])];
  buttons[index] = { ...buttons[index], [field]: value };
  update('buttons', buttons);
};

const removeMenuButton = (index: number) => {
  const buttons = (form.buttons || []).filter((_: any, i: number) => i !== index);
  update('buttons', buttons);
};

const moveMenuButton = (index: number, direction: number) => {
  const buttons = [...(form.buttons || [])];
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= buttons.length) return;
  [buttons[index], buttons[newIndex]] = [buttons[newIndex], buttons[index]];
  update('buttons', buttons);
};
  const createVariableInline = async (fieldName: string) => {
    if (!newVarName.trim()) return;
    setCreatingVar(true);
    try {
      await blocksAPI.createVariable(botId, { name: newVarName });
      // Обновляем форму и сообщаем родителю
      setForm((prev: any) => ({ ...prev, [fieldName]: newVarName }));
      setNewVarName('');
      alert(`✅ Переменная "${newVarName}" создана`);
      if (onVariableCreated) onVariableCreated();
    } catch (err: any) {
      alert(err.response?.data?.detail || err.message || 'Ошибка создания переменной');
    } finally {
      setCreatingVar(false);
    }
};

  const label = (text: string) => (
    <label className="block text-sm font-medium text-gray-700 mb-1">{text}</label>
  );

  const input = "w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500";

  const blockSelect = (key: string, label_text: string) => (
    <>
      {label(label_text)}
      <select
        value={form[key] || ''}
        onChange={(e) => update(key, e.target.value ? Number(e.target.value) : null)}
        className={input}
      >
        <option value="">-- Не переходить --</option>
        {blocks.map(b => (
          <option key={b.id} value={b.id}>{b.title}</option>
        ))}
      </select>
    </>
  );

  const variableSelect = (key: string, label_text: string) => (
    <div className="space-y-2">
      {label(label_text)}
      <select
        value={form[key] || ''}
        onChange={(e) => update(key, e.target.value)}
        className={input}
      >
        <option value="">-- Выберите --</option>
        {variables.map(v => (
          <option key={v.id} value={v.name}>{'{'}{v.name}{'}'}</option>
        ))}
      </select>
      
      {/* Создание новой переменной прямо здесь */}
      <div className="flex gap-2">
        <input
          type="text"
          value={newVarName}
          onChange={(e) => setNewVarName(e.target.value)}
          className={input}
          placeholder="Имя новой переменной"
        />
        <button
          onClick={() => createVariableInline(key)}
          disabled={creatingVar || !newVarName.trim()}
          className="px-3 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:bg-gray-300 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold">Настройка: {type}</h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {type === 'text' && (
            <>
              {label('Текст сообщения')}
              <textarea
                value={form.content || ''}
                onChange={(e) => update('content', e.target.value)}
                rows={5}
                className={input}
                placeholder="Привет, {имя}! Используй переменные в фигурных скобках."
              />
              <p className="text-xs text-gray-500">
                Переменные: {'{имя}'}, {'{возраст}'} — подставятся автоматически
              </p>
            </>
          )}
          {type === 'post' && (
            <>
              {label('Картинка (загрузить или ссылка)')}
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:border-blue-400 transition-colors">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                  id="post-image-upload"
                />
                <label htmlFor="post-image-upload" className="cursor-pointer">
                  {form.image_url ? (
                    <img src={form.image_url} alt="Превью" className="max-h-32 mx-auto rounded" />
                  ) : (
                    <div className="text-gray-500">📷 Нажми, чтобы выбрать картинку</div>
                  )}
                </label>
              </div>
              
              <div className="text-center text-xs text-gray-400">или</div>
              
              <input
                type="text"
                value={form.image_url || ''}
                onChange={(e) => update('image_url', e.target.value)}
                className={input}
                placeholder="https://example.com/image.jpg"
              />
              
              {label('Заголовок')}
              <input
                type="text"
                value={form.title || ''}
                onChange={(e) => update('title', e.target.value)}
                className={input}
                placeholder="Название товара или поста"
              />
              
              {label('Описание')}
              <textarea
                value={form.description || ''}
                onChange={(e) => update('description', e.target.value)}
                rows={4}
                className={input}
                placeholder="Подробное описание..."
              />
              
              {label('Текст кнопки (опционально)')}
              <input
                type="text"
                value={form.button_text || ''}
                onChange={(e) => update('button_text', e.target.value)}
                className={input}
                placeholder="Подробнее / Купить"
              />
              
              {blockSelect('target_block_id', 'Кнопка ведёт на блок')}
            </>
          )}
          {type === 'image' && (
  <>
    {label('Загрузить с компьютера')}
    <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:border-blue-400 transition-colors">
      <input
        type="file"
        accept="image/*"
        onChange={handleFileUpload}
        className="hidden"
        id="image-upload"
      />
      <label htmlFor="image-upload" className="cursor-pointer">
        {form.file_url ? (
          <img src={form.file_url} alt="Превью" className="max-h-32 mx-auto rounded" />
        ) : (
          <div className="text-gray-500">
            📷 Нажми, чтобы выбрать картинку
          </div>
        )}
      </label>
    </div>
    
    <div className="text-center text-xs text-gray-400">или</div>
    

    {label('Подпись')}
    <textarea
      value={form.caption || ''}
      onChange={(e) => update('caption', e.target.value)}
      rows={2}
      className={input}
    />
  </>
)}

          {type === 'file' && (
  <>
    {label('Загрузить с компьютера')}
    <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:border-blue-400 transition-colors">
      <input
        type="file"
        onChange={handleFileUpload}
        className="hidden"
        id="file-upload"
      />
      <label htmlFor="file-upload" className="cursor-pointer">
        <div className="text-gray-500">
          📎 Нажми, чтобы выбрать файл
        </div>
        {form.file_url && (
          <div className="text-sm text-green-600 mt-2">✅ Файл загружен</div>
        )}
      </label>
    </div>
    
    <div className="text-center text-xs text-gray-400">или</div>
    
    {label('Ссылка на файл')}
    <input
      type="text"
      value={form.file_url || ''}
      onChange={(e) => update('file_url', e.target.value)}
      className={input}
      placeholder="https://example.com/file.pdf"
    />
  </>
)}

          {type === 'button' && (
  <>
    {/* Текст сообщения перед кнопками */}
    {label('Текст сообщения перед кнопками')}
    <textarea
      value={form.text || ''}
      onChange={(e) => update('text', e.target.value)}
      className={input}
      placeholder="Выберите действие:"
      rows={3}
    />

    {/* Список кнопок */}
    <div className="border-t border-gray-200 dark:border-gray-700 pt-4 mt-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Кнопки ({(form.buttons || []).length})
        </span>
        <button
          type="button"
          onClick={addMenuButton}
          className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
        >
          + Добавить кнопку
        </button>
      </div>

      <div className="space-y-3">
        {(form.buttons || []).map((btn: any, index: number) => (
          <div
            key={index}
            className="p-3 bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-gray-200 dark:border-gray-700"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                Кнопка {index + 1}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => moveMenuButton(index, -1)}
                  disabled={index === 0}
                  className="p-1 text-gray-400 hover:text-blue-600 disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveMenuButton(index, 1)}
                  disabled={index === (form.buttons || []).length - 1}
                  className="p-1 text-gray-400 hover:text-blue-600 disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => removeMenuButton(index)}
                  className="p-1 text-red-400 hover:text-red-600"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {/* Текст кнопки */}
              <input
                type="text"
                value={btn.text || ''}
                onChange={(e) => updateMenuButton(index, 'text', e.target.value)}
                className={input}
                placeholder="Текст кнопки"
              />

              {/* Тип перехода */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => updateMenuButton(index, 'type', 'block')}
                  className={`flex-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    (btn.type || 'block') === 'block'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                  }`}
                >
                  📦 Блок
                </button>
                <button
                  type="button"
                  onClick={() => updateMenuButton(index, 'type', 'url')}
                  className={`flex-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    btn.type === 'url'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                  }`}
                >
                  🔗 Ссылка
                </button>
              </div>

              {/* Цель кнопки */}
              {(btn.type || 'block') === 'block' ? (
                <select
                  value={btn.target_block_id || ''}
                  onChange={(e) => updateMenuButton(index, 'target_block_id', Number(e.target.value) || null)}
                  className={input}
                >
                  <option value="">Выберите блок</option>
                  {blocks.map((b: any) => (
                    <option key={b.id} value={b.id}>{b.title}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={btn.url || ''}
                  onChange={(e) => updateMenuButton(index, 'url', e.target.value)}
                  className={input}
                  placeholder="https://example.com"
                />
              )}
            </div>
          </div>
        ))}

        {(form.buttons || []).length === 0 && (
          <div className="text-center py-6 text-gray-500 dark:text-gray-400 text-sm">
            Кнопок пока нет. Нажмите «+ Добавить кнопку».
          </div>
        )}
      </div>
    </div>
  </>
)}

          {type === 'input' && (
            <>
              {label('Вопрос пользователю')}
              <textarea
                value={form.question || ''}
                onChange={(e) => update('question', e.target.value)}
                rows={3}
                className={input}
                placeholder="Как тебя зовут?"
              />
              {variableSelect('variable', 'Сохранить ответ в переменную')}
              {blockSelect('next_block_id', 'После ввода перейти на блок')}
            </>
          )}

          {type === 'variable' && (
            <>
              {variableSelect('name', 'Имя переменной')}
              {label('Значение')}
              <input
                type="text"
                value={form.value || ''}
                onChange={(e) => update('value', e.target.value)}
                className={input}
                placeholder="true, 100, {другая_переменная}"
              />
            </>
          )}

          {type === 'condition' && (
            <>
              {variableSelect('variable', 'Переменная для проверки')}
              {label('Оператор')}
              <select
                value={form.operator || '=='}
                onChange={(e) => update('operator', e.target.value)}
                className={input}
              >
                <option value="==">равно (==)</option>
                <option value="!=">не равно (!=)</option>
                <option value=">">больше (&gt;)</option>
                <option value="<">меньше (&lt;)</option>
                <option value="contains">содержит</option>
              </select>
              {label('Сравнить со значением')}
              <input
                type="text"
                value={form.value || ''}
                onChange={(e) => update('value', e.target.value)}
                className={input}
                placeholder="18, true, Москва"
              />
              {blockSelect('true_block_id', 'Если ДА → блок')}
              {blockSelect('false_block_id', 'Если НЕТ → блок')}
            </>
          )}
          {type === 'command' && (
  <>
    {label('Команда или слово-триггер')}
    <input
      type="text"
      value={form.trigger || ''}
      onChange={(e) => update('trigger', e.target.value)}
      className={input}
      placeholder="/help, привет, меню"
    />
    <p className="text-xs text-gray-500">
      Бот среагирует когда пользователь напишет это слово или команду
    </p>
    {blockSelect('target_block_id', 'Перейти на блок')}
  </>
)}
          {type === 'counter' && (
  <>
    {variableSelect('variable', 'Переменная-счётчик')}
    {label('Действие')}
    <select
      value={form.action || 'add'}
      onChange={(e) => update('action', e.target.value)}
      className={input}
    >
      <option value="add">Прибавить (+)</option>
      <option value="subtract">Отнять (−)</option>
      <option value="set">Установить (=)</option>
      <option value="reset">Сбросить (0)</option>
    </select>
    {label('Число')}
    <input
      type="number"
      value={form.value || 1}
      onChange={(e) => update('value', Number(e.target.value))}
      className={input}
    />
    <p className="text-xs text-gray-500">
      Пример: очки +10, жизни −1
    </p>
  </>
)}

{type === 'random' && (
  <>
    {label('Случайный переход на один из блоков:')}
    <div className="space-y-2">
      {(form.options || []).map((blockId: number, i: number) => (
        <div key={i} className="flex items-center gap-2">
          <select
            value={blockId || ''}
            onChange={(e) => {
              const newOptions = [...(form.options || [])];
              newOptions[i] = e.target.value ? Number(e.target.value) : null;
              update('options', newOptions);
            }}
            className={input}
          >
            <option value="">-- Выберите блок --</option>
            {blocks.map(b => (
              <option key={b.id} value={b.id}>{b.title}</option>
            ))}
          </select>
          <button
            onClick={() => {
              const newOptions = (form.options || []).filter((_: any, idx: number) => idx !== i);
              update('options', newOptions);
            }}
            className="p-2 text-red-500 hover:bg-red-50 rounded"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
    <button
      onClick={() => update('options', [...(form.options || []), ''])}
      className="text-sm text-blue-600"
    >
      + Добавить вариант
    </button>
  </>
)}

          {type === 'game' && (
            <>
              {label('Вопрос')}
              <textarea
                value={form.question || ''}
                onChange={(e) => update('question', e.target.value)}
                rows={3}
                className={input}
              />
              {label('Варианты ответов')}
              {(form.options || ['', '', '', '']).map((opt: string, i: number) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={(form.correct_answer || 0) === i}
                    onChange={() => update('correct_answer', i)}
                    title="Правильный ответ"
                  />
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const newOptions = [...(form.options || [])];
                      newOptions[i] = e.target.value;
                      update('options', newOptions);
                    }}
                    className={input}
                    placeholder={`Вариант ${i + 1}`}
                  />
                </div>
              ))}
              <button
                onClick={() => update('options', [...(form.options || []), ''])}
                className="text-sm text-blue-600"
              >
                + Добавить вариант
              </button>
              {blockSelect('next_block_id', 'После ответа перейти на блок')}
            </>
          )}

          {type === 'payment' && (
            <>
              {label('Сумма')}
              <input
                type="number"
                value={form.amount || 100}
                onChange={(e) => update('amount', Number(e.target.value))}
                className={input}
              />
              {label('Описание')}
              <input
                type="text"
                value={form.description || ''}
                onChange={(e) => update('description', e.target.value)}
                className={input}
              />
            </>
          )}
        </div>

        <div className="flex gap-2 mt-6">
          <button
            onClick={() => onSave(form)}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            <Save className="w-4 h-4" />
            Сохранить
          </button>
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-gray-200 rounded-lg hover:bg-gray-300"
          >
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}