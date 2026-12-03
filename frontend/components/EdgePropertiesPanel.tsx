'use client';

import { useState } from 'react';
import { X, Save, Trash2 } from 'lucide-react';
import { nodesAPI } from '@/lib/api';

interface EdgePropertiesPanelProps {
  edge: any;
  onClose: () => void;
  onSave: (updatedEdge: any) => void;
  onDelete: (edgeId: number) => void;
}

export default function EdgePropertiesPanel({
  edge,
  onClose,
  onSave,
  onDelete,
}: EdgePropertiesPanelProps) {
  const [label, setLabel] = useState(edge.label || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await nodesAPI.updateEdge(parseInt(edge.id), { label });
      onSave({ ...edge, label });
      onClose();
    } catch (err) {
      alert('Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-80 bg-white border-l shadow-lg flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        <h3 className="font-bold text-lg">Свойства связи</h3>
        <button
          onClick={onClose}
          className="p-1 hover:bg-gray-100 rounded transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Текст кнопки
          </label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Например: 📦 Каталог"
          />
          <p className="text-xs text-gray-500 mt-1">
            Этот текст увидит пользователь на кнопке в боте
          </p>
        </div>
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
          onClick={() => onDelete(parseInt(edge.id))}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          Удалить связь
        </button>
      </div>
    </div>
  );
}
