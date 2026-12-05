'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import ReactFlow, {
  Node, Edge, addEdge, Connection,
  useNodesState, useEdgesState,
  Controls, Background, MiniMap,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { ArrowLeft, Plus, Play, Trash2, X , Menu} from 'lucide-react';
import { botsAPI, blocksAPI,plansAPI } from '@/lib/api';
import { debounce } from '@/lib/debounce'; 

import BlockNode from '@/components/builder/BlockNode';
import ElementEditor from '@/components/ElementEditor';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';

const nodeTypes = { block: BlockNode };

const ELEMENT_PALETTE = [
  { type: 'command', label: 'Команда', icon: '⌨️', emptyHint: 'Например: /start, /help' },
  { type: 'post', label: 'Пост', icon: '📰', emptyHint: 'Текст поста не задан' },
  { type: 'text', label: 'Текст', icon: '📝', emptyHint: 'Напишите текст сообщения' },
  { type: 'image', label: 'Изображение', icon: '🖼', emptyHint: 'Загрузите картинку' },
  { type: 'file', label: 'Файл', icon: '📎', emptyHint: 'Загрузите файл' },
  { type: 'button', label: 'Кнопка', icon: '🔘', emptyHint: 'Настройте переход' },
  { type: 'input', label: 'Поле ввода', icon: '⌨️', emptyHint: 'Ожидание ответа пользователя' },
  { type: 'variable', label: 'Переменная', icon: '💾', emptyHint: 'Сохранение данных' },
  { type: 'counter', label: 'Счётчик', icon: '🔢', emptyHint: 'Подсчёт значений' },
  { type: 'condition', label: 'Условие', icon: '🔀', emptyHint: 'Проверка условия' },
  { type: 'random', label: 'Случайный выбор', icon: '🎲', emptyHint: 'Случайный переход' },
  { type: 'payment', label: 'Оплата', icon: '💰', emptyHint: 'Настройте товар и цену' },
  { type: 'game', label: 'Игра', icon: '🎮', emptyHint: 'Создайте викторину' },
  { type: 'delay', label: 'Задержка', icon: '⏱', emptyHint: 'Пауза перед следующим шагом' },
];

// Функция получения описания элемента для панели
// Функция получения описания элемента для панели состава блока
function getElementDescription(el: any): { text: string; isEmpty: boolean } {
  const data = el.data || {};
  
  // Приоритетные поля для каждого типа
  const priorityFields: Record<string, string[]> = {
    text: ['content', 'text'],
    post: ['text', 'content', 'caption'],
    button: ['text', 'label'],
    image: ['url', 'image_url', 'file_url', 'caption'],
    file: ['file_name', 'url', 'name'],
    command: ['command', 'text'],
    input: ['placeholder', 'question', 'label'],
    variable: ['name', 'variable', 'value'],
    counter: ['variable', 'name'],
    condition: ['variable', 'condition'],
    payment: ['title', 'name', 'description'],
    game: ['question', 'title'],
    delay: ['seconds', 'duration', 'time'],
    random: [],
  };
  
  const fields = priorityFields[el.element_type] || [];
  
  // Ищем первое непустое значение в приоритетных полях
  for (const field of fields) {
    if (data[field] !== undefined && data[field] !== null && data[field] !== '') {
      const value = String(data[field]);
      return { 
        text: value.length > 40 ? value.substring(0, 40) + '…' : value, 
        isEmpty: false 
      };
    }
  }
  
  // Специальный случай для кнопки с меню (массив кнопок)
  if (el.element_type === 'button' && Array.isArray(data.buttons) && data.buttons.length > 0) {
    const blockButtons = data.buttons.filter((b: any) => b.type !== 'url' && b.target_block_id).length;
    const urlButtons = data.buttons.filter((b: any) => b.type === 'url' && b.url).length;
    let parts = [];
    if (blockButtons > 0) parts.push(`${blockButtons} на блоки`);
    if (urlButtons > 0) parts.push(`${urlButtons} на ссылки`);
    return { 
      text: `${data.buttons.length} кнопок: ${parts.join(', ')}`, 
      isEmpty: false 
    };
  }
  
  // Если не нашли в приоритетных — ищем любое строковое значение
  for (const [key, value] of Object.entries(data)) {
    if (value !== null && value !== undefined && value !== '') {
      if (typeof value === 'string' && value.trim()) {
        return { 
          text: value.length > 40 ? value.substring(0, 40) + '…' : value, 
          isEmpty: false 
        };
      }
      if (typeof value === 'number') {
        return { text: `${key}: ${value}`, isEmpty: false };
      }
    }
  }
  
  // Специальные случаи
  if (el.element_type === 'random') {
    return { text: 'Случайный переход', isEmpty: false };
  }
  
  // Совсем пусто
  const emptyLabels: Record<string, string> = {
    text: 'Текст не задан',
    post: 'Пост не настроен',
    button: 'Кнопка не настроена',
    image: 'Изображение не загружено',
    file: 'Файл не загружен',
    command: 'Команда не задана',
    input: 'Поле ввода',
    variable: 'Переменная не выбрана',
    counter: 'Счётчик не настроен',
    condition: 'Условие не настроено',
    payment: 'Оплата не настроена',
    game: 'Игра не настроена',
    delay: 'Задержка не задана',
  };
  
  return { 
    text: emptyLabels[el.element_type] || 'Элемент не настроен', 
    isEmpty: true 
  };
}

function truncate(text: string, max: number): string {
  if (!text) return '';
  return text.length > max ? text.substring(0, max) + '…' : text;
}
export default function BuilderPage() {
  const params = useParams();
  const router = useRouter();
  const botId = Number(params.id);
  const { theme, toggleTheme } = useTheme();

  const [bot, setBot] = useState<any>(null);
  const [blocks, setBlocks] = useState<any[]>([]);
  const [variables, setVariables] = useState<any[]>([]);
  const [selectedBlock, setSelectedBlock] = useState<any>(null);
  const [editingElement, setEditingElement] = useState<any>(null);
  const [showVariables, setShowVariables] = useState(false);
  const [newVarName, setNewVarName] = useState('');
  const [newVarDefault, setNewVarDefault] = useState('');
  const [loading, setLoading] = useState(true);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  const [reactFlowInstance, setReactFlowInstance] = useState<any>(null);
  const [currentPlan, setCurrentPlan] = useState<any>(null);
  const [showMobilePanel, setShowMobilePanel] = useState(false);
    // Временный fallback если ThemeProvider не работает


  useEffect(() => {
  loadData();
  
  // Автообновление тарифа каждые 15 секунд
  const planInterval = setInterval(async () => {
    try {
      const planData = await plansAPI.getCurrent();
      setCurrentPlan(planData);
      console.log('🔄 Тариф обновлён:', planData.plan?.name);
    } catch (err) {
      console.error('Ошибка обновления тарифа:', err);
    }
  }, 15000);
  
  // Обновление при возврате фокуса на окно
  const handleFocus = async () => {
    try {
      const planData = await plansAPI.getCurrent();
      setCurrentPlan(planData);
      console.log('🔄 Тариф обновлён при фокусе:', planData.plan?.name);
    } catch (err) {
      console.error(err);
    }
  };
  window.addEventListener('focus', handleFocus);
  
  return () => {
    clearInterval(planInterval);
    window.removeEventListener('focus', handleFocus);
  };
}, [botId]);
  const buildGraph = (blocksData: any[]) => {
  console.log('🔨 buildGraph: блоков получено:', blocksData.length);
  const flowNodes: Node[] = [];
  const flowEdges: Edge[] = [];

  blocksData.forEach((block, index) => {
    flowNodes.push({
      id: String(block.id),
      type: 'block',
      position: block.position || { x: 100 + (index % 3) * 250, y: 100 + Math.floor(index / 3) * 250 },
      data: {
        label: block.title,
        is_start: block.is_start,
        elements: block.elements || [],
        onEdit: () => setSelectedBlock(block),
        onDelete: () => {
          console.log('🗑️ Удаляем блок', block.id);
          deleteBlock(block.id);
        },
      },
    });

    (block.elements || []).forEach((el: any) => {
      const data = el.data || {};
      
      // Универсальная обработка переходов
      const addTargetEdge = (targetId: number, label: string, color: string, sourceHandle: string = 'source-bottom') => {
        if (!targetId) return;
        flowEdges.push({
          id: `e-${block.id}-${el.element_type}-${el.id}-${targetId}`,
          source: String(block.id),
          target: String(targetId),
          sourceHandle,
          targetHandle: 'target-top',
          label,
          type: 'bezier',
          animated: true,
          style: { stroke: color, strokeWidth: 2.5, opacity: 0.9 },
          markerEnd: { type: 'arrowclosed', color, width: 20, height: 20 },
          labelStyle: { fill: color, fontWeight: 600, fontSize: 12 },
          labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
          labelBgPadding: [6, 4] as [number, number],
          labelBgBorderRadius: 8,
        });
      };

      // Кнопки
      if (el.element_type === 'button') {
  if (Array.isArray(data.buttons)) {
    // Новый формат: меню из кнопок
    data.buttons.forEach((btn: any, i: number) => {
      if (btn.type !== 'url' && btn.target_block_id) {
        addTargetEdge(btn.target_block_id, btn.text || `Кнопка ${i + 1}`, '#3b82f6');
      }
    });
  } else if (data.target_block_id) {
    // Старый формат: одна кнопка
    addTargetEdge(data.target_block_id, data.text || '→', '#3b82f6');
  }
}
      
      // Условия
      if (el.element_type === 'condition') {
        if (data.true_block_id) {
          addTargetEdge(data.true_block_id, '✅ Да', '#10b981', 'source-right');
        }
        if (data.false_block_id) {
          addTargetEdge(data.false_block_id, '❌ Нет', '#ef4444', 'source-left');
        }
      }
      
      // Поля ввода
      if (el.element_type === 'input' && data.next_block_id) {
        addTargetEdge(data.next_block_id, '⌨️ после ввода', '#8b5cf6');
      }
      
      // Команды
      if (el.element_type === 'command' && data.next_block_id) {
        addTargetEdge(data.next_block_id, `/${data.command || ''}`, '#6b7280');
      }
      
      // Оплата
      if (el.element_type === 'payment') {
        if (data.success_block_id) {
          addTargetEdge(data.success_block_id, '✅ Оплата успешна', '#10b981', 'source-right');
        }
        if (data.fail_block_id) {
          addTargetEdge(data.fail_block_id, '❌ Оплата не прошла', '#ef4444', 'source-left');
        }
      }
      
      // Игра / викторина
      if (el.element_type === 'game') {
        if (data.correct_block_id) {
          addTargetEdge(data.correct_block_id, '✅ Правильно', '#10b981', 'source-right');
        }
        if (data.wrong_block_id) {
          addTargetEdge(data.wrong_block_id, '❌ Неправильно', '#ef4444', 'source-left');
        }
      }
      
      // Случайный выбор
      if (el.element_type === 'random' && Array.isArray(data.block_ids)) {
        data.block_ids.forEach((targetId: number, i: number) => {
          addTargetEdge(targetId, `🎲 Вариант ${i + 1}`, '#ec4899');
        });
      }
      
      // Пост (если есть переход после прочтения)
      if (el.element_type === 'post' && data.next_block_id) {
        addTargetEdge(data.next_block_id, '📰 далее', '#6366f1');
      }
      
      // Задержка (переход после паузы)
      if (el.element_type === 'delay' && data.next_block_id) {
        addTargetEdge(data.next_block_id, `⏱ ${data.seconds || 0}с`, '#6b7280');
      }
      
      // Переменная (переход после сохранения)
      if (el.element_type === 'variable' && data.next_block_id) {
        addTargetEdge(data.next_block_id, '💾 далее', '#8b5cf6');
      }
      
      // Счётчик (переход после изменения)
      if (el.element_type === 'counter' && data.next_block_id) {
        addTargetEdge(data.next_block_id, '🔢 далее', '#f59e0b');
      }
      
      // Файл / изображение (переход после отправки)
      if ((el.element_type === 'file' || el.element_type === 'image') && data.next_block_id) {
        addTargetEdge(data.next_block_id, '➡️ далее', '#6366f1');
      }
    });
  });

  console.log('📊 Создано нод:', flowNodes.length);
  console.log('📊 Создано эджей:', flowEdges.length);
  
  setNodes(flowNodes);
  setEdges(flowEdges);
};
  const loadData = async () => {
  try {
    const [botData, blocksData, varsData, planData] = await Promise.all([
      botsAPI.get(botId),
      blocksAPI.getBlocks(botId),
      blocksAPI.getVariables(botId),
      plansAPI.getCurrent(),
    ]);
    setBot(botData);
    const blocksArr = Array.isArray(blocksData) ? blocksData : [];
    setBlocks(blocksArr);
    setVariables(Array.isArray(varsData) ? varsData : []);
    setCurrentPlan(planData);
    buildGraph(blocksArr);
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(false);
  }
};

const addBlock = async () => {
  let newPosition = { x: 250, y: 250 };
  
  if (nodes.length > 0) {
    const maxX = Math.max(...nodes.map(n => n.position.x));
    const maxY = Math.max(...nodes.map(n => n.position.y));
    newPosition = { x: maxX + 280, y: maxY };
  }
  
  try {
    const newBlock = await blocksAPI.createBlock(botId, {
      title: `Блок ${blocks.length + 1}`,
      position: newPosition,
      is_start: blocks.length === 0,
    });
    
    await loadData();
    
    if (reactFlowInstance) {
      setTimeout(() => {
        reactFlowInstance.setCenter(newPosition.x + 100, newPosition.y + 50, { zoom: 1, duration: 500 });
      }, 100);
    }
  } catch (err: any) {
    const msg = err.response?.data?.detail || 'Ошибка создания блока';
    alert(msg);
    if (err.response?.status === 403) {
      router.push('/dashboard/plans');
    }
  }
};  // ← ЗАКРЫВАЮЩАЯ СКОБКА addBlock

const deleteBlock = async (blockId: number) => {
  console.log('🗑️ deleteBlock вызван для', blockId);
  
  try {
    console.log('🔄 Вызываю blocksAPI.deleteBlock...');
    const result = await blocksAPI.deleteBlock(blockId);
    console.log('✅ DELETE ответ от сервера:', result);
    
    if (selectedBlock?.id === blockId) setSelectedBlock(null);
    
    console.log('🔄 Перезагружаю данные...');
    await loadData();
    console.log('✅ Данные перезагружены');
  } catch (err: any) {
    console.error('❌ Ошибка в deleteBlock:', err);
    alert('Ошибка удаления блока: ' + (err.message || 'неизвестная ошибка'));
  }
};
  const addElement = async (elementType: string) => {
  if (!selectedBlock) return;
  
  // Проверка доступности по тарифу
  if (currentPlan && currentPlan.plan) {
    let allowedElements: string[] = [];
    const rawAllowed = currentPlan.plan.allowed_elements;
    
    if (rawAllowed) {
      if (typeof rawAllowed === 'string') {
        try {
          allowedElements = JSON.parse(rawAllowed);
        } catch {
          allowedElements = rawAllowed.split(',').map((s: string) => s.trim());
        }
      } else if (Array.isArray(rawAllowed)) {
        allowedElements = rawAllowed;
      }
    }
    
    if (!allowedElements.includes(elementType)) {
      alert(`Элемент "${elementType}" недоступен на тарифе "${currentPlan.plan.name}".\n\nОбновите тариф в разделе Тарифы.`);
      router.push('/dashboard/plans');
      return;
    }
  }
  
  try {
    const newElement = await blocksAPI.addElement(selectedBlock.id, {
      element_type: elementType,
      data: {},
    });
    await loadData();
    const updated = await blocksAPI.getBlocks(botId);
    const block = updated.find((b: any) => b.id === selectedBlock.id);
    if (block) {
      setSelectedBlock(block);
      const el = block.elements.find((e: any) => e.id === newElement.id);
      if (el) setEditingElement(el);
    }
  } catch (err: any) {
    const msg = err.response?.data?.detail || 'Ошибка добавления элемента';
    alert(msg);
    if (err.response?.status === 403) {
      router.push('/dashboard/plans');
    }
  }
};
  const saveElement = async (data: any) => {
  if (!editingElement) return;
  try {
    await blocksAPI.updateElement(editingElement.id, { data });
    setEditingElement(null);
    
    // Перезагружаем данные и принудительно перестраиваем граф
    const [botData, blocksData, varsData, planData] = await Promise.all([
      botsAPI.get(botId),
      blocksAPI.getBlocks(botId),
      blocksAPI.getVariables(botId),
      plansAPI.getCurrent(),
    ]);
    
    setBot(botData);
    const blocksArr = Array.isArray(blocksData) ? blocksData : [];
    setBlocks(blocksArr);
    setVariables(Array.isArray(varsData) ? varsData : []);
    setCurrentPlan(planData);
    
    // Принудительно перестраиваем граф с новыми данными
    buildGraph(blocksArr);
    
    // Обновляем выбранный блок
    const block = blocksArr.find((b: any) => b.id === selectedBlock?.id);
    if (block) setSelectedBlock(block);
    
    console.log('✅ Элемент сохранён, граф перестроен');
  } catch (err) {
    alert('Ошибка сохранения');
  }
};

  const deleteElement = async (elementId: number) => {
  console.log('🗑️ Удаляю элемент', elementId);
  try {
    await blocksAPI.deleteElement(elementId);
    console.log('✅ Элемент удалён');
    await loadData();
    // Обновляем выбранный блок
    const updated = await blocksAPI.getBlocks(botId);
    const block = updated.find((b: any) => b.id === selectedBlock?.id);
    if (block) setSelectedBlock(block);
  } catch (err) {
    alert('Ошибка удаления элемента');
    console.error(err);
  }
};

  const moveElement = async (index: number, direction: number) => {
  if (!selectedBlock) return;
  const elements = selectedBlock.elements;
  const newIndex = index + direction;
  
  if (newIndex < 0 || newIndex >= elements.length) return;
  
  const currentEl = elements[index];
  const swapEl = elements[newIndex];
  
  try {
    // Меняем местами sort_order
    await blocksAPI.updateElement(currentEl.id, { sort_order: newIndex });
    await blocksAPI.updateElement(swapEl.id, { sort_order: index });
    
    // Перезагружаем данные
    await loadData();
    const updated = await blocksAPI.getBlocks(botId);
    const block = updated.find((b: any) => b.id === selectedBlock.id);
    if (block) setSelectedBlock(block);
  } catch (err) {
    console.error('Ошибка перестановки:', err);
  }
};

    // 🔑 Оптимизация: Debounce для сохранения позиции (задержка 500мс)
  const saveNodePositionDebounced = useMemo(
    () => debounce(async (nodeId: string, position: any) => {
      try {
        await blocksAPI.updateBlock(Number(nodeId), { position });
        console.log(`✅ Позиция блока ${nodeId} сохранена`);
      } catch (err) {
        console.error('Ошибка сохранения позиции:', err);
      }
    }, 500), // 500 миллисекунд задержки
    []
  );

  const handleNodeDragStop = useCallback((_: any, node: Node) => {
    // Вызываем debounce-функцию. Запрос уйдет только через 500мс после отпускания мыши.
    saveNodePositionDebounced(node.id, node.position);
  }, [saveNodePositionDebounced]);
  // Обработчик ручных соединений (пользователь тянет связь)
  const onConnect = async (connection: Connection) => {
    console.log('🔗 Соединение:', connection);
    
    if (!connection.source || !connection.target) return;
    
    // Защита от соединения с самим собой
    if (connection.source === connection.target) {
      alert('Нельзя соединить блок с самим собой');
      return;
    }
    
    try {
      // Создаём кнопку-переход между блоками
      const newElement = await blocksAPI.addElement(Number(connection.source), {
        element_type: 'button',
        data: {
          text: 'Перейти',
          target_block_id: Number(connection.target),
        },
      });
      
      console.log('✅ Создан элемент:', newElement);
      
      // Добавляем визуальную связь с плавными кривыми
      setEdges((eds) => addEdge({
        ...connection,
        id: `e-${connection.source}-manual-${newElement.id}`,
        sourceHandle: 'source-bottom',
        targetHandle: 'target-top',
        label: 'Перейти',
        type: 'bezier',
        animated: true,
        style: { 
          stroke: '#3b82f6', 
          strokeWidth: 2.5,
          opacity: 0.9,
        },
        markerEnd: {
          type: 'arrowclosed',
          color: '#3b82f6',
          width: 20,
          height: 20,
        },
        labelStyle: { 
          fill: '#3b82f6', 
          fontWeight: 600,
          fontSize: 12,
        },
        labelBgStyle: { 
          fill: '#ffffff', 
          fillOpacity: 0.9,
        },
        labelBgPadding: [6, 4] as [number, number],
        labelBgBorderRadius: 8,
      }, eds));
      
      // Перезагружаем данные, чтобы связь сохранилась
      await loadData();
      
      console.log('✅ Соединение создано и сохранено');
    } catch (err: any) {
      console.error('❌ Ошибка соединения:', err);
      alert('Не удалось создать переход: ' + (err.message || ''));
    }
  };
  const handleStartBot = async () => {
    try {
      await botsAPI.start(botId);
      alert('✅ Бот запущен!');
      await loadData();
    } catch (err) {
      alert('Ошибка запуска');
    }
  };

  const addVariable = async () => {
    if (!newVarName.trim()) return;
    try {
      await blocksAPI.createVariable(botId, {
        name: newVarName,
        default_value: newVarDefault,
      });
      setNewVarName('');
      setNewVarDefault('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Ошибка создания переменной');
    }
  };

  const deleteVariable = async (varId: number) => {
  console.log('🗑️ Удаляю переменную', varId);
  try {
    console.log('🔄 Вызываю blocksAPI.deleteVariable...');
    const result = await blocksAPI.deleteVariable(varId);
    console.log('✅ Переменная удалена:', result);
    await loadData();
  } catch (err: any) {
    console.error('❌ Ошибка удаления:', err);
    console.error('❌ Детали:', err.response?.data, err.message);
    alert('Ошибка удаления переменной: ' + (err.message || 'неизвестная'));
  }
};
  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Загрузка...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-gray-50 dark:bg-gray-900 transition-colors duration-300">
      {/* Header */}
      {/* Header */}
<header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm px-3 sm:px-6 py-2 sm:py-3 flex items-center justify-between transition-colors duration-300">
  <div className="flex items-center gap-2 sm:gap-4">
    <button
      onClick={() => router.push('/dashboard')}
      className="p-1.5 sm:p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
    >
      <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
    </button>
    <div>
      <h1 className="text-sm sm:text-lg font-bold flex items-center gap-2 text-gray-900 dark:text-white">
        <span className="truncate max-w-[150px] sm:max-w-none">{bot?.name}</span>
        <span className={`hidden sm:inline text-xs px-2 py-0.5 rounded-full ${
          bot?.is_running
            ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
            : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
        }`}>
          {bot?.is_running ? '🟢 работает' : '⚪ остановлен'}
        </span>
      </h1>
      <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:block">Конструктор блоков</p>
    </div>
  </div>
  
  <div className="flex items-center gap-1 sm:gap-2">
    <button
      onClick={toggleTheme}
      className="p-1.5 sm:p-2 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
      title={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
    >
      {theme === 'light' ? (
        <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-gray-700" />
      ) : (
        <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-500" />
      )}
    </button>
    
    {/* Кнопка мобильной панели — только на мобильных */}
    {selectedBlock && (
      <button
        onClick={() => setShowMobilePanel(true)}
        className="sm:hidden p-1.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
      >
        <Menu className="w-4 h-4" />
      </button>
    )}
    
    <button
      onClick={addBlock}
      className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-1.5 sm:py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 shadow-sm transition-colors font-medium text-xs sm:text-base"
    >
      <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
      <span className="hidden sm:inline">Блок</span>
    </button>
    
    {bot?.is_running ? (
      <button
        onClick={async () => {
          await botsAPI.stop(botId);
          await loadData();
        }}
        className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-1.5 sm:py-2 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors font-medium text-xs sm:text-base"
      >
        <span>⏹</span>
      </button>
    ) : (
      <button
        onClick={handleStartBot}
        className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-1.5 sm:py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 shadow-sm transition-colors text-xs sm:text-base"
      >
        <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        <span className="hidden sm:inline">Запустить</span>
      </button>
    )}
  </div>
</header>

      {/* Основной контент: панель слева + холст справа */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Панель редактирования блока - СЛЕВА */}
        {selectedBlock && (
          
  <aside className="w-80 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 shadow-lg flex flex-col transition-colors duration-300">
    <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700 bg-gradient-to-r from-blue-50 to-white dark:from-gray-700 dark:to-gray-800">
          
      <div>
        
        <h3 className="font-bold text-lg text-gray-900 dark:text-white">{selectedBlock.title}</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          
          {selectedBlock.elements?.length || 0} элементов
          
        </p>
      </div>
      <button
        onClick={() => setSelectedBlock(null)}
        className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
      >
        <X className="w-5 h-5 text-gray-600 dark:text-gray-400" />
      </button>
      
    </div>

    <div className="flex-1 overflow-y-auto p-4 space-y-2">
      {selectedBlock.elements?.length === 0 && (
  <div className="text-center py-8 px-4">
    <div className="w-16 h-16 bg-gradient-to-br from-blue-100 to-purple-100 dark:from-blue-900/30 dark:to-purple-900/30 rounded-2xl flex items-center justify-center mx-auto mb-3">
      <span className="text-3xl">✨</span>
    </div>
    <p className="text-gray-700 dark:text-gray-300 font-medium mb-1">
      Блок пока пуст
    </p>
    <p className="text-gray-500 dark:text-gray-400 text-xs mb-4">
      Добавьте элементы из палитры ниже, чтобы наполнить блок контентом
    </p>
    <div className="flex flex-wrap gap-1.5 justify-center">
      <span className="px-2 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg text-xs">📝 Текст</span>
      <span className="px-2 py-1 bg-green-50 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-lg text-xs">🔘 Кнопка</span>
      <span className="px-2 py-1 bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded-lg text-xs">🖼 Картинка</span>
    </div>
  </div>
)}

      {selectedBlock.elements?.map((el: any, index: number) => {
  const paletteItem = ELEMENT_PALETTE.find(p => p.type === el.element_type);
  const description = getElementDescription(el);
  
  return (
    <div
      key={el.id}
      onClick={() => setEditingElement(el)}
      className={`group flex items-center justify-between p-3 rounded-xl cursor-pointer border-2 transition-all ${
        description.isEmpty
          ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 hover:border-amber-400 dark:hover:border-amber-600'
          : 'bg-gray-50 dark:bg-gray-700/50 border-transparent hover:border-blue-300 dark:hover:border-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30'
      }`}
    >
      {/* Кнопки перестановки */}
      <div className="flex flex-col gap-0.5 mr-2" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={() => moveElement(index, -1)}
          disabled={index === 0}
          className="p-0.5 text-gray-400 dark:text-gray-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20"
        >
          ↑
        </button>
        <button
          onClick={() => moveElement(index, 1)}
          disabled={index === selectedBlock.elements.length - 1}
          className="p-0.5 text-gray-400 dark:text-gray-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20"
        >
          ↓
        </button>
      </div>

      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="text-2xl flex-shrink-0">
          {paletteItem?.icon || '⚙️'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-gray-900 dark:text-white flex items-center gap-1.5">
            {paletteItem?.label || el.element_type}
            {description.isEmpty && (
              <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 rounded-full">
                не настроен
              </span>
            )}
          </div>
          <div className={`text-xs truncate max-w-[180px] ${
            description.isEmpty 
              ? 'text-amber-600 dark:text-amber-400 italic' 
              : 'text-gray-500 dark:text-gray-400'
          }`}>
            {description.text}
          </div>
        </div>
      </div>
      
      <button
        onClick={(e) => { e.stopPropagation(); deleteElement(el.id); }}
        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg opacity-0 group-hover:opacity-100 transition-all flex-shrink-0"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
})}
    </div>

    <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
      <h4 className="text-sm font-semibold mb-3 text-gray-700 dark:text-gray-300">Добавить элемент:</h4>
      
      {/* Сетка элементов */}
      {/* Сетка элементов */}
      {/* Сетка элементов */}
<div className="grid grid-cols-2 gap-2">
  {ELEMENT_PALETTE.map(({ type, label, icon }) => {
    // ОТЛАДКА: смотрим что реально приходит
    const rawAllowed = currentPlan?.plan?.allowed_elements;
    
    console.log(`🔍 Элемент "${type}":`, {
      currentPlan: !!currentPlan,
      planName: currentPlan?.plan?.name,
      allowedRaw: rawAllowed,
      allowedType: typeof rawAllowed,
      isArray: Array.isArray(rawAllowed),
    });
    
    // Безопасное получение списка разрешённых элементов
    let allowedElements: string[] = [];
    if (rawAllowed) {
      if (typeof rawAllowed === 'string') {
        try {
          allowedElements = JSON.parse(rawAllowed);
        } catch {
          allowedElements = rawAllowed.split(',').map((s: string) => s.trim());
        }
      } else if (Array.isArray(rawAllowed)) {
        allowedElements = rawAllowed;
      }
    }
    
    const isAllowed = !currentPlan || !currentPlan.plan || allowedElements.includes(type);
    
    console.log(`🔍 Элемент "${type}": allowedElements=`, allowedElements, `→ isAllowed=`, isAllowed);
    
    return (
      <button
        key={type}
        onClick={() => isAllowed ? addElement(type) : alert(`Элемент "${label}" доступен на платных тарифах.\nОбновите тариф.`)}
        disabled={!isAllowed}
        className={`flex items-center gap-2 p-2.5 border-2 rounded-xl transition-all text-sm font-medium ${
          isAllowed
            ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300'
            : 'bg-gray-100 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-400 dark:text-gray-600 cursor-not-allowed opacity-60'
        }`}
        title={isAllowed ? label : `Недоступно на тарифе ${currentPlan?.plan?.name || ''}`}
      >
        <span className="text-lg">{icon}</span>
        <span>{label}</span>
        {!isAllowed && <span className="ml-auto text-xs">🔒</span>}
      </button>
    );
  })}
</div>      
      {/* Кнопка переменных — отдельно, вне сетки */}
      <button
        onClick={() => setShowVariables(true)}
        className="w-full mt-3 flex items-center justify-center gap-2 px-3 py-2 bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/50 border border-purple-200 dark:border-purple-800 transition-colors text-sm font-medium"
      >
        💾 Переменные ({variables.length})
      </button>
    </div>
  </aside>
)}

        {/* Холст со схемой - СПРАВА */}
<main className="flex-1">
          <ReactFlow
  nodes={nodes}
  edges={edges}
  onNodesChange={onNodesChange}
  onEdgesChange={onEdgesChange}
  onConnect={onConnect}
  onNodeDragStop={handleNodeDragStop}
  onInit={setReactFlowInstance}
  nodeTypes={nodeTypes}
  fitView
  fitViewOptions={{ padding: 0.3, maxZoom: 1.2 }}
  deleteKeyCode={null}
  snapToGrid={true}
  snapGrid={[15, 15]}
  connectionLineStyle={{ stroke: '#3b82f6', strokeWidth: 2 }}
  defaultEdgeOptions={{
    type: 'bezier',
    animated: true,
  }}
  className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800"
>
  <Background color="#aaa" gap={20} size={1} />
  <Controls />
  <MiniMap 
    nodeColor={(node) => node.data?.is_start ? '#10b981' : '#3b82f6'}
  />
</ReactFlow>
        </main>
      </div>

      {/* Модалка редактирования элемента */}
      {editingElement && (
        <ElementEditor
          element={editingElement}
          blocks={blocks}
          variables={variables}
          botId={botId}
          onSave={saveElement}
          onClose={() => setEditingElement(null)}
          onVariableCreated={loadData}
        />
      )}

      {/* Модалка переменных */}
      {showVariables && (
  <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-gray-200 dark:border-gray-700">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-gray-900 dark:text-white">Переменные бота</h3>
        <button onClick={() => setShowVariables(false)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded">
          <X className="w-5 h-5 text-gray-600 dark:text-gray-400" />
        </button>
      </div>

      <div className="space-y-2 mb-4 max-h-60 overflow-y-auto">
        {variables.length === 0 && (
          <p className="text-gray-500 dark:text-gray-400 text-sm text-center py-4">
            Переменных пока нет
          </p>
        )}
        {variables.map((v: any) => (
          <div key={v.id} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
            <div>
              <div className="font-medium text-sm text-gray-900 dark:text-white">{'{'}{v.name}{'}'}</div>
              {v.default_value && (
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  По умолчанию: {v.default_value}
                </div>
              )}
            </div>
            <button
              onClick={() => deleteVariable(v.id)}
              className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-3 border-t border-gray-200 dark:border-gray-700 pt-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Имя переменной
          </label>
          <input
            type="text"
            value={newVarName}
            onChange={(e) => setNewVarName(e.target.value)}
            className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 dark:text-white"
            placeholder="имя, возраст, оплачено"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Значение по умолчанию
          </label>
          <input
            type="text"
            value={newVarDefault}
            onChange={(e) => setNewVarDefault(e.target.value)}
            className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 dark:text-white"
            placeholder="0, false, пусто"
          />
        </div>
        <button
          onClick={addVariable}
          className="w-full px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors"
        >
          + Добавить переменную
        </button>
      </div>
    </div>
  </div>
)}
    </div>
  );
}