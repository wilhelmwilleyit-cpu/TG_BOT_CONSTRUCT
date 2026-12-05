'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import ReactFlow, {
  Node, Edge, addEdge, Connection,
  useNodesState, useEdgesState,
  Controls, Background, MiniMap,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { ArrowLeft, Plus, Play, Trash2, X, Menu, Hash, Pencil } from 'lucide-react';
import { botsAPI, blocksAPI, plansAPI } from '@/lib/api';
import { debounce } from '@/lib/debounce';
import BlockNode from '@/components/builder/BlockNode';
import ElementEditor from '@/components/ElementEditor';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';

const nodeTypes = { block: BlockNode };

const ELEMENT_PALETTE = [
  { type: 'command', label: 'Команда', icon: '⌨️' },
  { type: 'post', label: 'Пост', icon: '📰' },
  { type: 'text', label: 'Текст', icon: '📝' },
  { type: 'image', label: 'Изображение', icon: '🖼' },
  { type: 'file', label: 'Файл', icon: '📎' },
  { type: 'button', label: 'Кнопка', icon: '🔘' },
  { type: 'input', label: 'Поле ввода', icon: '💬' },
  { type: 'variable', label: 'Переменная', icon: '💾' },
  { type: 'counter', label: 'Счётчик', icon: '🔢' },
  { type: 'condition', label: 'Условие', icon: '🔀' },
  { type: 'random', label: 'Случайный выбор', icon: '🎲' },
  { type: 'payment', label: 'Оплата', icon: '💰' },
  { type: 'game', label: 'Игра', icon: '🎮' },
  { type: 'delay', label: 'Задержка', icon: '⏱' },
];

function getElementDescription(el: any): { text: string; isEmpty: boolean } {
  const data = el.data || {};
  const priorityFields: Record<string, string[]> = {
    text: ['content', 'text'],
    post: ['text', 'content', 'caption'],
    button: ['text', 'label'],
    image: ['url', 'image_url', 'file_url', 'caption'],
    file: ['file_name', 'url', 'name'],
    command: ['command', 'trigger', 'text'],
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
  for (const field of fields) {
    if (data[field] !== undefined && data[field] !== null && data[field] !== '') {
      const value = String(data[field]);
      return { text: value.length > 40 ? value.substring(0, 40) + '…' : value, isEmpty: false };
    }
  }

  if (el.element_type === 'button' && Array.isArray(data.buttons) && data.buttons.length > 0) {
    return { text: `${data.buttons.length} кнопок в меню`, isEmpty: false };
  }

  for (const [key, value] of Object.entries(data)) {
    if (value !== null && value !== undefined && value !== '') {
      if (typeof value === 'string' && value.trim()) {
        return { text: value.length > 40 ? value.substring(0, 40) + '…' : value, isEmpty: false };
      }
      if (typeof value === 'number') return { text: `${key}: ${value}`, isEmpty: false };
    }
  }

  if (el.element_type === 'random') return { text: 'Случайный переход', isEmpty: false };

  const emptyLabels: Record<string, string> = {
    text: 'Текст не задан', post: 'Пост не настроен', button: 'Кнопка не настроена',
    image: 'Изображение не загружено', file: 'Файл не загружен', command: 'Команда не задана',
    input: 'Поле ввода', variable: 'Переменная не выбрана', counter: 'Счётчик не настроен',
    condition: 'Условие не настроено', payment: 'Оплата не настроена',
    game: 'Игра не настроена', delay: 'Задержка не задана',
  };
  return { text: emptyLabels[el.element_type] || 'Элемент не настроен', isEmpty: true };
}

function getElementPreview(el: any): string | null {
  const data = el.data || {};
  switch (el.element_type) {
    case 'text': return data.content || null;
    case 'post': return [data.title, data.description].filter(Boolean).join('\n') || null;
    case 'button':
      if (Array.isArray(data.buttons) && data.buttons.length > 0)
        return data.buttons.map((b: any) => `🔘 ${b.text || 'Без текста'}`).join('\n');
      return data.text ? `🔘 ${data.text}` : null;
    case 'image': return data.caption ? `🖼 ${data.caption}` : (data.file_url ? '🖼 (изображение)' : null);
    case 'file': return data.file_name || data.file_url ? `📎 ${data.file_name || 'файл'}` : null;
    case 'command': return data.trigger ? `${data.trigger} → переход` : null;
    case 'input': return data.question ? `❓ ${data.question}` : null;
    case 'variable': return data.name ? `{${data.name}} = ${data.value || '?'}` : null;
    case 'counter': return data.variable ? `${data.variable}: ${data.action || 'add'} ${data.value ?? 1}` : null;
    case 'condition': return data.variable ? `ЕСЛИ ${data.variable} ${data.operator || '=='} ${data.value ?? '?'}` : null;
    case 'random': return Array.isArray(data.options) && data.options.length ? `🎲 ${data.options.length} вариантов` : null;
    case 'delay': return data.seconds ? `⏱ Пауза ${data.seconds} сек` : null;
    case 'game':
      if (data.question) {
        const opts = (data.options || []).map((o: string, i: number) => `${i + 1}. ${o}`).join('\n');
        return `${data.question}\n${opts}`;
      }
      return null;
    case 'payment': return data.amount ? `💰 ${data.description || 'Оплата'} — ${data.amount} ₽` : null;
    default: return null;
  }
}

export default function BuilderPage() {
  const params = useParams();
  const router = useRouter();
  const botId = Number(params.id);
  const { theme, toggleTheme } = useTheme();

  const [bot, setBot] = useState<any>(null);
  const [blocks, setBlocks] = useState<any[]>([]);
  const [variables, setVariables] = useState<any[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<number | null>(null);
  const [editingElement, setEditingElement] = useState<any>(null);
  const [showVariables, setShowVariables] = useState(false);
  const [newVarName, setNewVarName] = useState('');
  const [newVarDefault, setNewVarDefault] = useState('');
  const [loading, setLoading] = useState(true);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [reactFlowInstance, setReactFlowInstance] = useState<any>(null);
  const [currentPlan, setCurrentPlan] = useState<any>(null);

  // 🔑 Производный state — всегда синхронен с blocks
  const selectedBlock = useMemo(
    () => (selectedBlockId ? blocks.find((b: any) => b.id === selectedBlockId) || null : null),
    [selectedBlockId, blocks]
  );

  // 🔑 Черновик названия блока для inline-редактирования
  const [titleDraft, setTitleDraft] = useState('');
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitleDraft(selectedBlock?.title || '');
  }, [selectedBlock?.id]);

  useEffect(() => {
    loadData();
    const planInterval = setInterval(async () => {
      try {
        const planData = await plansAPI.getCurrent();
        setCurrentPlan(planData);
      } catch (err) {
        console.error('Ошибка обновления тарифа:', err);
      }
    }, 15000);
    const handleFocus = async () => {
      try {
        const planData = await plansAPI.getCurrent();
        setCurrentPlan(planData);
      } catch (err) { console.error(err); }
    };
    window.addEventListener('focus', handleFocus);
    return () => { clearInterval(planInterval); window.removeEventListener('focus', handleFocus); };
  }, [botId]);

  const buildGraph = (blocksData: any[]) => {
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
          onEdit: () => setSelectedBlockId(block.id),
          onDelete: () => deleteBlock(block.id),
        },
      });

      (block.elements || []).forEach((el: any) => {
        const data = el.data || {};
        const addTargetEdge = (targetId: number, label: string, color: string, sourceHandle = 'source-bottom') => {
          if (!targetId) return;
          flowEdges.push({
            id: `e-${block.id}-${el.element_type}-${el.id}-${targetId}`,
            source: String(block.id), target: String(targetId),
            sourceHandle, targetHandle: 'target-top', label,
            type: 'bezier', animated: true,
            style: { stroke: color, strokeWidth: 2.5, opacity: 0.9 },
            markerEnd: { type: 'arrowclosed', color, width: 20, height: 20 },
            labelStyle: { fill: color, fontWeight: 600, fontSize: 12 },
            labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
            labelBgPadding: [6, 4] as [number, number],
            labelBgBorderRadius: 8,
          });
        };

        if (el.element_type === 'button') {
          if (Array.isArray(data.buttons)) {
            data.buttons.forEach((btn: any, i: number) => {
              if (btn.type !== 'url' && btn.target_block_id) addTargetEdge(btn.target_block_id, btn.text || `Кнопка ${i + 1}`, '#3b82f6');
            });
          } else if (data.target_block_id) addTargetEdge(data.target_block_id, data.text || '→', '#3b82f6');
        }
        if (el.element_type === 'condition') {
          if (data.true_block_id) addTargetEdge(data.true_block_id, '✅ Да', '#10b981', 'source-right');
          if (data.false_block_id) addTargetEdge(data.false_block_id, '❌ Нет', '#ef4444', 'source-left');
        }
        if (el.element_type === 'input' && data.next_block_id) addTargetEdge(data.next_block_id, '⌨️ после ввода', '#8b5cf6');
        if (el.element_type === 'command' && data.next_block_id) addTargetEdge(data.next_block_id, `/${data.command || ''}`, '#6b7280');
        if (el.element_type === 'payment') {
          if (data.success_block_id) addTargetEdge(data.success_block_id, '✅ Оплата успешна', '#10b981', 'source-right');
          if (data.fail_block_id) addTargetEdge(data.fail_block_id, '❌ Оплата не прошла', '#ef4444', 'source-left');
        }
        if (el.element_type === 'game') {
          if (data.correct_block_id) addTargetEdge(data.correct_block_id, '✅ Правильно', '#10b981', 'source-right');
          if (data.wrong_block_id) addTargetEdge(data.wrong_block_id, '❌ Неправильно', '#ef4444', 'source-left');
        }
        if (el.element_type === 'random' && Array.isArray(data.block_ids)) {
          data.block_ids.forEach((targetId: number, i: number) => addTargetEdge(targetId, `🎲 Вариант ${i + 1}`, '#ec4899'));
        }
        if (el.element_type === 'post' && data.next_block_id) addTargetEdge(data.next_block_id, '📰 далее', '#6366f1');
        if (el.element_type === 'delay' && data.next_block_id) addTargetEdge(data.next_block_id, `⏱ ${data.seconds || 0}с`, '#6b7280');
        if (el.element_type === 'variable' && data.next_block_id) addTargetEdge(data.next_block_id, '💾 далее', '#8b5cf6');
        if (el.element_type === 'counter' && data.next_block_id) addTargetEdge(data.next_block_id, '🔢 далее', '#f59e0b');
        if ((el.element_type === 'file' || el.element_type === 'image') && data.next_block_id) addTargetEdge(data.next_block_id, '➡️ далее', '#6366f1');
      });
    });

    setNodes(flowNodes);
    setEdges(flowEdges);
  };

  const loadData = async () => {
    try {
      const [botData, blocksData, varsData, planData] = await Promise.all([
        botsAPI.get(botId), blocksAPI.getBlocks(botId), blocksAPI.getVariables(botId), plansAPI.getCurrent(),
      ]);
      setBot(botData);
      const blocksArr = Array.isArray(blocksData) ? blocksData : [];
      setBlocks(blocksArr);
      setVariables(Array.isArray(varsData) ? varsData : []);
      setCurrentPlan(planData);
      buildGraph(blocksArr);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const addBlock = async () => {
    let newPosition = { x: 250, y: 250 };
    if (nodes.length > 0) {
      const maxX = Math.max(...nodes.map(n => n.position.x));
      const maxY = Math.max(...nodes.map(n => n.position.y));
      newPosition = { x: maxX + 280, y: maxY };
    }
    try {
      await blocksAPI.createBlock(botId, {
        title: `Блок ${blocks.length + 1}`,
        position: newPosition,
        is_start: blocks.length === 0,
      });
      await loadData();
      if (reactFlowInstance) {
        setTimeout(() => reactFlowInstance.setCenter(newPosition.x + 100, newPosition.y + 50, { zoom: 1, duration: 500 }), 100);
      }
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка создания блока');
      if (err.response?.status === 403) router.push('/dashboard/plans');
    }
  };

  const deleteBlock = async (blockId: number) => {
    if (!confirm('Удалить этот блок и все его элементы?')) return;
    try {
      await blocksAPI.deleteBlock(blockId);
      if (selectedBlockId === blockId) setSelectedBlockId(null);
      await loadData();
    } catch (err: any) {
      alert('Ошибка удаления блока: ' + (err.message || ''));
    }
  };

  // 🔑 Переименование блока (inline, без перезагрузки страницы)
  const renameBlock = useCallback(async (blockId: number, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      const current = blocks.find(b => b.id === blockId);
      setTitleDraft(current?.title || '');
      return;
    }
    // Локально обновляем blocks и ноду на холсте — мгновенно, без мерцания
    setBlocks(prev => prev.map(b => b.id === blockId ? { ...b, title: trimmed } : b));
    setNodes(prev => prev.map(n => n.id === String(blockId) ? { ...n, data: { ...n.data, label: trimmed } } : n));
    try {
      await blocksAPI.updateBlock(blockId, { title: trimmed });
    } catch (err) {
      console.error('Ошибка переименования:', err);
      await loadData(); // откат к серверному состоянию
    }
  }, [blocks, setBlocks, setNodes]);

  const addElement = async (elementType: string) => {
    if (!selectedBlock) return;
    if (currentPlan?.plan) {
      let allowedElements: string[] = [];
      const rawAllowed = currentPlan.plan.allowed_elements;
      if (rawAllowed) {
        if (typeof rawAllowed === 'string') {
          try { allowedElements = JSON.parse(rawAllowed); } catch { allowedElements = rawAllowed.split(',').map((s: string) => s.trim()); }
        } else if (Array.isArray(rawAllowed)) allowedElements = rawAllowed;
      }
      if (allowedElements.length && !allowedElements.includes(elementType)) {
        alert(`Элемент "${elementType}" недоступен на тарифе "${currentPlan.plan.name}".\nОбновите тариф.`);
        router.push('/dashboard/plans');
        return;
      }
    }
    try {
      const newElement = await blocksAPI.addElement(selectedBlock.id, { element_type: elementType, data: {} });
      await loadData();
      const updated = await blocksAPI.getBlocks(botId);
      const block = updated.find((b: any) => b.id === selectedBlock.id);
      const el = block?.elements.find((e: any) => e.id === newElement.id);
      if (el) setEditingElement(el);
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка добавления элемента');
      if (err.response?.status === 403) router.push('/dashboard/plans');
    }
  };

  const saveElement = async (data: any) => {
    if (!editingElement) return;
    try {
      await blocksAPI.updateElement(editingElement.id, { data });
      setEditingElement(null);
      await loadData();
    } catch (err) { alert('Ошибка сохранения'); }
  };

  const deleteElement = async (elementId: number) => {
    try { await blocksAPI.deleteElement(elementId); await loadData(); }
    catch (err) { alert('Ошибка удаления элемента'); console.error(err); }
  };

  const moveElement = async (index: number, direction: number) => {
    if (!selectedBlock) return;
    const elements = selectedBlock.elements;
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= elements.length) return;
    const currentEl = elements[index];
    const swapEl = elements[newIndex];
    try {
      await blocksAPI.updateElement(currentEl.id, { sort_order: newIndex });
      await blocksAPI.updateElement(swapEl.id, { sort_order: index });
      await loadData();
    } catch (err) { console.error('Ошибка перестановки:', err); }
  };

  const saveNodePositionDebounced = useMemo(
    () => debounce(async (nodeId: string, position: any) => {
      try { await blocksAPI.updateBlock(Number(nodeId), { position }); }
      catch (err) { console.error('Ошибка сохранения позиции:', err); }
    }, 500),
    []
  );

  const handleNodeDragStop = useCallback((_: any, node: Node) => {
    saveNodePositionDebounced(node.id, node.position);
  }, [saveNodePositionDebounced]);

  const onConnect = async (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    if (connection.source === connection.target) { alert('Нельзя соединить блок с самим собой'); return; }
    try {
      const newElement = await blocksAPI.addElement(Number(connection.source), {
        element_type: 'button', data: { text: 'Перейти', target_block_id: Number(connection.target) },
      });
      setEdges((eds) => addEdge({
        ...connection, id: `e-${connection.source}-manual-${newElement.id}`,
        sourceHandle: 'source-bottom', targetHandle: 'target-top', label: 'Перейти',
        type: 'bezier', animated: true,
        style: { stroke: '#3b82f6', strokeWidth: 2.5, opacity: 0.9 },
        markerEnd: { type: 'arrowclosed', color: '#3b82f6', width: 20, height: 20 },
        labelStyle: { fill: '#3b82f6', fontWeight: 600, fontSize: 12 },
        labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
        labelBgPadding: [6, 4] as [number, number], labelBgBorderRadius: 8,
      }, eds));
      await loadData();
    } catch (err: any) { alert('Не удалось создать переход: ' + (err.message || '')); }
  };

  const handleStartBot = async () => {
    try { await botsAPI.start(botId); await loadData(); }
    catch (err: any) { alert(err.response?.data?.detail || 'Ошибка запуска'); }
  };

  const addVariable = async () => {
    if (!newVarName.trim()) return;
    try {
      await blocksAPI.createVariable(botId, { name: newVarName, default_value: newVarDefault });
      setNewVarName(''); setNewVarDefault(''); await loadData();
    } catch (err: any) { alert(err.message || 'Ошибка создания переменной'); }
  };

  const deleteVariable = async (varId: number) => {
    try { await blocksAPI.deleteVariable(varId); await loadData(); }
    catch (err: any) { alert('Ошибка удаления переменной: ' + (err.message || '')); }
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">Загрузка...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-gray-50 dark:bg-gray-900 transition-colors duration-300">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm px-3 sm:px-6 py-2 sm:py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 sm:gap-4">
          <button onClick={() => router.push('/dashboard')} className="p-1.5 sm:p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
            <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <div>
            <h1 className="text-sm sm:text-lg font-bold flex items-center gap-2 text-gray-900 dark:text-white">
              <span className="truncate max-w-[150px] sm:max-w-none">{bot?.name}</span>
              <span className={`hidden sm:inline text-xs px-2 py-0.5 rounded-full ${
                bot?.is_running ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
              }`}>{bot?.is_running ? '🟢 работает' : '⚪ остановлен'}</span>
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:block">Конструктор блоков</p>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <button onClick={toggleTheme} className="p-1.5 sm:p-2 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700">
            {theme === 'light' ? <Moon className="w-4 h-4 sm:w-5 sm:h-5" /> : <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-500" />}
          </button>
          <button onClick={addBlock} className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-1.5 sm:py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium text-xs sm:text-base">
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" /><span className="hidden sm:inline">Блок</span>
          </button>
          {bot?.is_running ? (
            <button onClick={async () => { await botsAPI.stop(botId); await loadData(); }}
              className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-1.5 sm:py-2 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded-lg hover:bg-red-100 font-medium text-xs sm:text-base">
              <span>⏹</span><span className="hidden sm:inline">Остановить</span>
            </button>
          ) : (
            <button onClick={handleStartBot} className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-1.5 sm:py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-xs sm:text-base">
              <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4" /><span className="hidden sm:inline">Запустить</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* 🔑 ЛЕВАЯ ПАНЕЛЬ — строго пополам */}
        {selectedBlock && (
          <aside className="w-[380px] bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 flex flex-col">
            {/* Шапка панели с inline-редактированием названия */}
            <div className="p-3 border-b border-gray-200 dark:border-gray-700 bg-gradient-to-r from-blue-50 to-white dark:from-gray-700 dark:to-gray-800 flex items-center gap-2">
              <Pencil className="w-4 h-4 text-blue-500 flex-shrink-0" />
              <input
                ref={titleInputRef}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={(e) => { if (e.target.value.trim() !== selectedBlock.title) renameBlock(selectedBlock.id, e.target.value); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setTitleDraft(selectedBlock.title); (e.target as HTMLInputElement).blur(); } }}
                className="flex-1 min-w-0 bg-transparent border border-transparent hover:border-gray-300 dark:hover:border-gray-600 focus:border-blue-500 focus:bg-white dark:focus:bg-gray-900 rounded-lg px-2 py-1 text-base font-bold text-gray-900 dark:text-white outline-none transition-all"
                placeholder="Название блока"
                maxLength={60}
              />
              <button onClick={() => setShowVariables(true)} className="p-1.5 rounded-lg bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 hover:bg-purple-100 flex-shrink-0" title="Переменные">
                <Hash className="w-4 h-4" />
                <span className="ml-1 text-xs font-semibold">{variables.length}</span>
              </button>
              <button onClick={() => setSelectedBlockId(null)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg flex-shrink-0">
                <X className="w-5 h-5 text-gray-600 dark:text-gray-400" />
              </button>
            </div>

            {/* 🔑 ВЕРХНЯЯ ПОЛОВИНА: состав блока */}
            <div className="h-1/2 flex flex-col min-h-0">
              <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700/50 bg-gray-50/50 dark:bg-gray-900/30 flex items-center justify-between">
                <span>📦 Состав блока</span>
                <span className="text-[10px] px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-full font-bold">
                  {selectedBlock.elements?.length || 0}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {selectedBlock.elements?.length === 0 ? (
                  <div className="text-center py-6 px-4">
                    <div className="w-14 h-14 bg-gradient-to-br from-blue-100 to-purple-100 dark:from-blue-900/30 dark:to-purple-900/30 rounded-2xl flex items-center justify-center mx-auto mb-2">
                      <span className="text-2xl">✨</span>
                    </div>
                    <p className="text-gray-700 dark:text-gray-300 font-medium text-sm mb-1">Блок пока пуст</p>
                    <p className="text-gray-500 dark:text-gray-400 text-xs">Добавьте элементы из палитры ниже</p>
                  </div>
                ) : (
                  selectedBlock.elements.map((el: any, index: number) => {
                    const paletteItem = ELEMENT_PALETTE.find(p => p.type === el.element_type);
                    const description = getElementDescription(el);
                    const preview = getElementPreview(el);
                    return (
                      <div key={el.id} className={`group rounded-xl border-2 overflow-hidden transition-all ${
                        description.isEmpty
                          ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800'
                          : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-500'
                      }`}>
                        <div onClick={() => setEditingElement(el)} className="flex items-center gap-2.5 p-2.5 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/20">
                          <span className="w-6 h-6 flex items-center justify-center bg-gray-100 dark:bg-gray-700 rounded-lg text-xs font-bold text-gray-600 dark:text-gray-300 flex-shrink-0">{index + 1}</span>
                          <span className="text-lg flex-shrink-0">{paletteItem?.icon || '⚙️'}</span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-1.5">
                              <span className="truncate">{paletteItem?.label || el.element_type}</span>
                              {description.isEmpty && <span className="text-[9px] px-1 py-0.5 bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 rounded-full font-medium flex-shrink-0">⚠️</span>}
                            </div>
                            <div className={`text-xs truncate ${description.isEmpty ? 'text-amber-600 dark:text-amber-400 italic' : 'text-gray-500 dark:text-gray-400'}`}>{description.text}</div>
                          </div>
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                            <button onClick={(e) => { e.stopPropagation(); moveElement(index, -1); }} disabled={index === 0} className="p-1 text-gray-400 hover:text-blue-600 disabled:opacity-20 text-xs">↑</button>
                            <button onClick={(e) => { e.stopPropagation(); moveElement(index, 1); }} disabled={index === selectedBlock.elements.length - 1} className="p-1 text-gray-400 hover:text-blue-600 disabled:opacity-20 text-xs">↓</button>
                            <button onClick={(e) => { e.stopPropagation(); deleteElement(el.id); }} className="p-1 text-red-400 hover:text-red-600 rounded">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {preview && (
                          <div className="px-2.5 pb-2.5 pt-0">
                            <div className="bg-gray-50 dark:bg-gray-900/50 rounded-lg p-2 border border-gray-200 dark:border-gray-700">
                              <div className="text-[9px] uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-0.5 font-semibold">👁 В Telegram</div>
                              <div className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap break-words line-clamp-2">{preview}</div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* 🔑 НИЖНЯЯ ПОЛОВИНА: палитра элементов */}
            <div className="h-1/2 flex flex-col min-h-0 border-t-2 border-dashed border-gray-200 dark:border-gray-700">
              <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 bg-gray-50/50 dark:bg-gray-900/30 border-b border-gray-100 dark:border-gray-700/50">
                ➕ Добавить элемент
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                <div className="grid grid-cols-2 gap-2">
                  {ELEMENT_PALETTE.map(({ type, label, icon }) => {
                    const rawAllowed = currentPlan?.plan?.allowed_elements;
                    let allowedElements: string[] = [];
                    if (rawAllowed) {
                      if (typeof rawAllowed === 'string') {
                        try { allowedElements = JSON.parse(rawAllowed); } catch { allowedElements = rawAllowed.split(',').map((s: string) => s.trim()); }
                      } else if (Array.isArray(rawAllowed)) allowedElements = rawAllowed;
                    }
                    const isAllowed = !allowedElements.length || allowedElements.includes(type);
                    return (
                      <button key={type} onClick={() => isAllowed ? addElement(type) : alert(`Элемент "${label}" доступен на платных тарифах.`)}
                        disabled={!isAllowed}
                        className={`flex items-center gap-2 p-2 border-2 rounded-xl transition-all text-sm font-medium ${
                          isAllowed
                            ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300'
                            : 'bg-gray-100 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-400 dark:text-gray-600 cursor-not-allowed opacity-60'
                        }`}
                        title={isAllowed ? label : `Недоступно на тарифе ${currentPlan?.plan?.name || ''}`}>
                        <span className="text-lg">{icon}</span>
                        <span className="truncate">{label}</span>
                        {!isAllowed && <span className="ml-auto text-xs">🔒</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* Холст */}
        <main className="flex-1">
          <ReactFlow
            nodes={nodes} edges={edges}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
            onConnect={onConnect} onNodeDragStop={handleNodeDragStop}
            onInit={setReactFlowInstance} nodeTypes={nodeTypes}
            fitView fitViewOptions={{ padding: 0.3, maxZoom: 1.2 }}
            deleteKeyCode={null} snapToGrid={true} snapGrid={[15, 15]}
            connectionLineStyle={{ stroke: '#3b82f6', strokeWidth: 2 }}
            defaultEdgeOptions={{ type: 'bezier', animated: true }}
            className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800"
          >
            <Background color="#aaa" gap={20} size={1} />
            <Controls />
            <MiniMap nodeColor={(node) => node.data?.is_start ? '#10b981' : '#3b82f6'} />
          </ReactFlow>
        </main>
      </div>

      {/* Модалка редактирования элемента */}
      {editingElement && (
        <ElementEditor
          element={editingElement} blocks={blocks} variables={variables} botId={botId}
          onSave={saveElement} onClose={() => setEditingElement(null)} onVariableCreated={loadData}
        />
      )}

      {/* Модалка переменных */}
      {showVariables && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">Переменные бота</h3>
              <button onClick={() => setShowVariables(false)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2 mb-4 max-h-60 overflow-y-auto">
              {variables.length === 0 && <p className="text-gray-500 text-sm text-center py-4">Переменных пока нет</p>}
              {variables.map((v: any) => (
                <div key={v.id} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                  <div>
                    <div className="font-medium text-sm text-gray-900 dark:text-white">{'{'}{v.name}{'}'}</div>
                    {v.default_value && <div className="text-xs text-gray-500 dark:text-gray-400">По умолчанию: {v.default_value}</div>}
                  </div>
                  <button onClick={() => deleteVariable(v.id)} className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
            <div className="space-y-3 border-t border-gray-200 dark:border-gray-700 pt-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Имя переменной</label>
                <input type="text" value={newVarName} onChange={(e) => setNewVarName(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 dark:text-white" placeholder="имя, возраст, оплачено" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Значение по умолчанию</label>
                <input type="text" value={newVarDefault} onChange={(e) => setNewVarDefault(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-purple-500 dark:text-white" placeholder="0, false, пусто" />
              </div>
              <button onClick={addVariable} className="w-full px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700">+ Добавить переменную</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}