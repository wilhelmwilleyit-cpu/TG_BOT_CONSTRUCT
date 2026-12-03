'use client';

import { useState, useEffect } from 'react';
import { X, Save, Trash2 } from 'lucide-react';
import { nodesAPI } from '@/lib/api';

interface NodePropertiesPanelProps {
  botId: number;
  node: any;
  onClose: () => void;
  onSave: (updatedNode: any) => void;
  onDelete: (nodeId: number) => void;
}

export default function NodePropertiesPanel({
  botId,
  node,
  onClose,
  onSave,
  onDelete,
}: NodePropertiesPanelProps) {
  const [title, setTitle] = useState(node.data?.label || node.data?.title || '');
  const [text, setText] = useState(node.data?.text || '');
  const [question, setQuestion] = useState(node.data?.question || '');
  const [options, setOptions] = useState<string[]>(node.data?.options || []);
  const [correctAnswer, setCorrectAnswer] = useState<number>(node.data?.correct_answer || 0);
  const [saving, setSaving] = useState(false);

  const nodeType = node.data?.nodeType || node.nodeType || 'screen';

  const handleSave = async () => {
    setSaving(true);
    try {
      const data: any = { title };
      
      if (nodeType === 'screen') {
        data.text = text;
      } else if (nodeType === 'input') {
        data.question = question;
      } else if (nodeType === 'quiz') {
        data.question = question;
        data.options = options.filter(o => o.trim() !== '');
        data.correct_answer = correctAnswer;
      }

      await nodesAPI.updateNode(parseInt(node.id), {
        title,
        data,
      });

      onSave({ ...node, data: { ...node.data, ...data, label: title } });
      onClose();
    } catch (err) {
      alert('Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  const handleAddOption = () => {
    setOptions([...options, '']);
  };

  const handleOptionChange = (index: number, value: string) => {
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);
  };

  const handleRemoveOption = (index: number) => {
    const newOptions = options.filter((_, i) => i !== index);
    setOptions(newOptions);
    if (correctAnswer >= newOptions.length) {
      setCorrectAnswer(Math.max(0, newOptions.length - 1));
    }
  };

  return (
    <div className="w-80 bg-white border-l shadow-lg flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        <h3 className="font-bold text-lg">Свойства ноды</h3>
        <button
          onClick={onClose}
          className="p-1 hover:bg-gray-100 rounded transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Название */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Название ноды
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Например: Приветствие"
          />
        </div>

        {/* Поля для экрана */}
        {nodeType === 'screen' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Текст экрана
            </label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="Привет! Выбери действие:"
            />
            <p className="text-xs text-gray-500 mt-1">
              Поддерживается HTML: &lt;b&gt;жирный&lt;/b&gt;, &lt;i&gt;курсив&lt;/i&gt;
            </p>
          </div>
        )}

        {/* Поля для ввода */}
        {nodeType === 'input' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Вопрос пользователю
            </label>
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              placeholder="Как тебя зовут?"
            />
          </div>
        )}

        {/* Поля для викторины */}
        {nodeType === 'quiz' && (
          <>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Вопрос
              </label>
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-pink-500 focus:border-transparent"
                placeholder="Какая столица Франции?"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Варианты ответов
              </label>
              <div className="space-y-2">
                {options.map((option, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctAnswer"
                      checked={correctAnswer === index}
                      onChange={() => setCorrectAnswer(index)}
                      className="w-4 h-4"
                      title="Правильный ответ"
                    />
                    <input
                      type="text"
                      value={option}
                      onChange={(e) => handleOptionChange(index, e.target.value)}
                      className="flex-1 px-2 py-1 border border-gray-300 rounded focus:ring-2 focus:ring-pink-500"
                      placeholder={`Вариант ${index + 1}`}
                    />
                    <button
                      onClick={() => handleRemoveOption(index)}
                      className="p-1 hover:bg-red-50 rounded text-red-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                onClick={handleAddOption}
                className="mt-2 text-sm text-pink-600 hover:text-pink-800"
              >
                + Добавить вариант
              </button>
              <p className="text-xs text-gray-500 mt-1">
                Отметь радио-кнопкой правильный ответ
              </p>
            </div>
          </>
        )}

        {/* Заглушка для других типов */}
        {['condition', 'action', 'media', 'payment', 'webhook'].includes(nodeType) && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
            <p className="text-sm text-yellow-800">
              ⚙️ Настройки для типа «{nodeType}» появятся в следующем шаге.
            </p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-4 border-t space-y-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Сохранение...' : 'Сохранить'}
        </button>
        <button
          onClick={() => onDelete(parseInt(node.id))}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          Удалить ноду
        </button>
      </div>
    </div>
  );
}