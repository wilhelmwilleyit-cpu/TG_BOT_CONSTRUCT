import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import { Trash2, Rocket } from 'lucide-react';

interface BlockNodeData {
  label: string;
  is_start: boolean;
  elements: any[];
  onEdit?: () => void;
  onDelete?: () => void;
}

// Конфигурация элементов: иконка + цвет + функция получения описания
const ELEMENT_CONFIG: Record<string, { 
  icon: string; 
  color: string;
  getDescription: (el: any) => string;
}> = {
  command: {
    icon: '⌨️',
    color: 'bg-gray-100 dark:bg-gray-700',
    getDescription: (el) => el.data?.command ? `/${el.data.command}` : 'Команда не задана',
  },
  post: {
    icon: '📰',
    color: 'bg-indigo-100 dark:bg-indigo-900/30',
    getDescription: (el) => el.data?.text ? truncate(el.data.text, 20) : 'Пост не настроен',
  },
  text: {
    icon: '📝',
    color: 'bg-blue-100 dark:bg-blue-900/30',
    getDescription: (el) => el.data?.content ? truncate(el.data.content, 25) : 'Текст не задан',
  },
  image: {
    icon: '🖼',
    color: 'bg-purple-100 dark:bg-purple-900/30',
    getDescription: (el) => el.data?.url ? 'Изображение загружено' : 'Изображение не загружено',
  },
  file: {
    icon: '📎',
    color: 'bg-gray-100 dark:bg-gray-700',
    getDescription: (el) => el.data?.file_name || 'Файл не загружен',
  },
  button: {
    icon: '🔘',
    color: 'bg-green-100 dark:bg-green-900/30',
    getDescription: (el) => el.data?.text ? truncate(el.data.text, 20) : 'Кнопка без текста',
  },
  input: {
    icon: '⌨️',
    color: 'bg-cyan-100 dark:bg-cyan-900/30',
    getDescription: (el) => el.data?.placeholder ? truncate(el.data.placeholder, 20) : 'Ожидание ввода',
  },
  variable: {
    icon: '💾',
    color: 'bg-purple-100 dark:bg-purple-900/30',
    getDescription: (el) => el.data?.name ? `Переменная: ${el.data.name}` : 'Переменная не задана',
  },
  counter: {
    icon: '🔢',
    color: 'bg-orange-100 dark:bg-orange-900/30',
    getDescription: (el) => el.data?.variable ? `Счётчик: ${el.data.variable}` : 'Счётчик не настроен',
  },
  condition: {
    icon: '🔀',
    color: 'bg-yellow-100 dark:bg-yellow-900/30',
    getDescription: (el) => el.data?.variable ? `Если ${el.data.variable} ${el.data.operator || ''} ${el.data.value || ''}` : 'Условие не настроено',
  },
  random: {
    icon: '🎲',
    color: 'bg-pink-100 dark:bg-pink-900/30',
    getDescription: (el) => 'Случайный переход',
  },
  payment: {
    icon: '💰',
    color: 'bg-emerald-100 dark:bg-emerald-900/30',
    getDescription: (el) => el.data?.title ? truncate(el.data.title, 20) : 'Оплата не настроена',
  },
  game: {
    icon: '🎮',
    color: 'bg-red-100 dark:bg-red-900/30',
    getDescription: (el) => el.data?.question ? truncate(el.data.question, 20) : 'Игра не настроена',
  },
  delay: {
    icon: '⏱',
    color: 'bg-gray-100 dark:bg-gray-700',
    getDescription: (el) => el.data?.seconds ? `Пауза ${el.data.seconds} сек` : 'Задержка не задана',
  },
};

function truncate(text: string, max: number): string {
  if (!text) return '';
  return text.length > max ? text.substring(0, max) + '…' : text;
}

function BlockNode({ data, selected }: { data: BlockNodeData; selected?: boolean }) {
  return (
    <div
      onClick={(e) => {
        if (data.onEdit) data.onEdit();
      }}
      className={`group relative px-4 py-3 rounded-xl shadow-lg bg-white dark:bg-gray-800 border-2 min-w-[220px] max-w-[260px] cursor-pointer transition-all duration-300 hover:shadow-2xl hover:scale-105 ${
        selected
          ? 'border-blue-500 dark:border-blue-400 shadow-xl ring-4 ring-blue-200 dark:ring-blue-900/50'
          : 'border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-500'
      }`}
    >
      {/* Точки соединений */}
      <Handle 
        id="target-top" 
        type="target" 
        position={Position.Top} 
        className="!w-3 !h-3 !bg-blue-500 !border-2 !border-white dark:!border-gray-800 hover:!scale-125 transition-transform" 
      />
      <Handle 
        id="source-bottom" 
        type="source" 
        position={Position.Bottom} 
        className="!w-3 !h-3 !bg-green-500 !border-2 !border-white dark:!border-gray-800 hover:!scale-125 transition-transform" 
      />
      <Handle 
        id="source-right" 
        type="source" 
        position={Position.Right} 
        className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-white dark:!border-gray-800 hover:!scale-125 transition-transform" 
      />
      <Handle 
        id="source-left" 
        type="source" 
        position={Position.Left} 
        className="!w-3 !h-3 !bg-red-500 !border-2 !border-white dark:!border-gray-800 hover:!scale-125 transition-transform" 
      />
      
      {/* Кнопка удаления */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (data.onDelete) data.onDelete();
        }}
        className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all hover:bg-red-600 hover:scale-110 z-10"
        title="Удалить блок"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
      
      {/* Заголовок блока */}
      <div className="flex items-start justify-between gap-2 mb-2 pb-2 border-b border-gray-100 dark:border-gray-700">
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm flex items-center gap-1.5 text-gray-900 dark:text-white">
            {data.is_start && (
              <span className="inline-flex items-center justify-center w-5 h-5 bg-green-100 dark:bg-green-900/30 rounded-full flex-shrink-0">
                <Rocket className="w-3 h-3 text-green-600 dark:text-green-400" />
              </span>
            )}
            <span className="truncate">{data.label}</span>
          </div>
        </div>
      </div>

      {/* Список элементов с контентом */}
      {data.elements.length > 0 ? (
        <div className="space-y-1.5">
          {data.elements.slice(0, 4).map((el, i) => {
            const config = ELEMENT_CONFIG[el.element_type] || {
              icon: '⚙️',
              color: 'bg-gray-100 dark:bg-gray-700',
              getDescription: () => 'Элемент',
            };
            
            return (
              <div 
                key={i} 
                className={`flex items-start gap-2 p-1.5 rounded-lg ${config.color} text-left`}
                title={config.getDescription(el)}
              >
                <span className="text-sm flex-shrink-0">{config.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 leading-tight">
                    {config.getDescription(el)}
                  </div>
                </div>
              </div>
            );
          })}
          
          {data.elements.length > 4 && (
            <div className="text-xs text-gray-400 dark:text-gray-500 text-center py-1">
              + ещё {data.elements.length - 4} {getElementsWord(data.elements.length - 4)}
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-3">
          <div className="text-2xl mb-1 opacity-50">📦</div>
          <div className="text-xs text-gray-400 dark:text-gray-500">Блок пуст</div>
        </div>
      )}
    </div>
  );
}

function getElementsWord(count: number): string {
  if (count === 1) return 'элемент';
  if (count >= 2 && count <= 4) return 'элемента';
  return 'элементов';
}

export default memo(BlockNode);