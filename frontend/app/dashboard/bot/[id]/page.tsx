'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import ReactFlow, {
  Node, Edge, addEdge, Connection,
  useNodesState, useEdgesState,
  Controls, Background, MiniMap, Panel,
} from 'reactflow';
import 'reactflow/dist/style.css';
import {
  ArrowLeft, Play, Square, Monitor, MessageSquare,
  GitBranch, Zap, Image, HelpCircle, Upload, Save
} from 'lucide-react';
import { botsAPI, nodesAPI } from '@/lib/api';
import EdgePropertiesPanel from '@/components/EdgePropertiesPanel';
import NodePropertiesPanel from '@/components/NodePropertiesPanel';
const NODE_TYPES = [
  { type: 'screen', label: 'Экран', icon: Monitor, color: 'blue' },
  { type: 'input', label: 'Ввод', icon: MessageSquare, color: 'purple' },
  { type: 'condition', label: 'Условие', icon: GitBranch, color: 'yellow' },
  { type: 'action', label: 'Действие', icon: Zap, color: 'orange' },
  { type: 'media', label: 'Медиа', icon: Image, color: 'green' },
  { type: 'quiz', label: 'Викторина', icon: HelpCircle, color: 'pink' },
];

export default function BotBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const botId = Number(params.id);

  const [bot, setBot] = useState<any>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<any>(null);
  const [selectedEdge, setSelectedEdge] = useState<any>(null);
  useEffect(() => {
    loadBot();
  }, [botId]);

  const loadBot = async () => {
    try {
      const [botData, nodesData, edgesData] = await Promise.all([
        botsAPI.get(botId),
        nodesAPI.getNodes(botId),
        nodesAPI.getEdges(botId),
      ]);
      
      setBot(botData);
      
      // Конвертируем ноды в формат React Flow
      const flowNodes = nodesData.map((n: any) => ({
        id: String(n.id),
        type: 'default',
        position: n.position,
        data: {
          label: n.title,
          nodeType: n.node_type,
          ...n.data,
        },
      }));
      
      const flowEdges = edgesData.map((e: any) => ({
        id: String(e.id),
        source: String(e.source),
        target: String(e.target),
        label: e.label,
        animated: true,
      }));
      
      setNodes(flowNodes);
      setEdges(flowEdges);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const onConnect = useCallback(async (params: Connection) => {
    try {
      const edge = await nodesAPI.createEdge(botId, {
        source: parseInt(params.source!),
        target: parseInt(params.target!),
        label: '→',
      });
      setEdges(eds => addEdge({
        id: String(edge.id),
        source: params.source!,
        target: params.target!,
        label: '→',
        animated: true,
      }, eds));
    } catch (err) {
      alert('Ошибка создания связи');
    }
  }, [botId, setEdges]);

 const addNode = async (type: string) => {
  const position = { x: Math.random() * 400 + 100, y: Math.random() * 400 + 100 };
  try {
    const node = await nodesAPI.createNode(botId, {
      node_type: type,
      title: `Новая ${type}`,
      position,
      data: { text: type === 'screen' ? 'Текст экрана' : '' },
      is_start: false,
    });
    
    const newNode = {
      id: String(node.id),
      type: 'default',
      position,
      data: { label: node.title, nodeType: type, ...node.data },
    };
    
    setNodes(nds => [...nds, newNode]);
    
    // Сразу открываем панель редактирования
    setSelectedNode(newNode);
    setSelectedEdge(null);
  } catch (err) {
    alert('Ошибка создания ноды');
  }
};

  const handleStartBot = async () => {
    try {
      await botsAPI.start(botId);
      alert('✅ Бот запущен!');
    } catch (err) {
      alert('Ошибка запуска');
    }
  };

  if (loading) {
    return <div className="h-screen flex items-center justify-center">Загрузка...</div>;
  }

  return (
    <div className="h-screen flex flex-col">
      {/* Header */}
      <header className="bg-white border-b px-6 py-4 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <button onClick={() => router.push('/dashboard')} className="p-2 hover:bg-gray-100 rounded">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl font-bold">{bot?.name}</h1>
        </div>
        <button onClick={handleStartBot} className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700">
          <Play className="w-4 h-4" />
          Запустить
        </button>
      </header>

      <div className="flex-1 flex">
        {/* Левая панель — типы нод */}
        <aside className="w-64 bg-white border-r p-4 overflow-y-auto">
          <h2 className="font-bold mb-4">Добавить ноду</h2>
          <div className="space-y-2">
            {NODE_TYPES.map(({ type, label, icon: Icon, color }) => (
              <button
                key={type}
                onClick={() => addNode(type)}
                className={`w-full flex items-center gap-3 p-3 rounded-lg border hover:shadow-md transition-shadow bg-${color}-50 border-${color}-200`}
              >
                <Icon className={`w-5 h-5 text-${color}-600`} />
                <span className="font-medium">{label}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Холст */}
        <main className="flex-1">
          <ReactFlow
  nodes={nodes}
  edges={edges}
  onNodesChange={onNodesChange}
  onEdgesChange={onEdgesChange}
  onConnect={onConnect}
  onNodeClick={(_, node) => { setSelectedNode(node); setSelectedEdge(null); }}
onEdgeClick={(_, edge) => { setSelectedEdge(edge); setSelectedNode(null); }}
onPaneClick={() => { setSelectedNode(null); setSelectedEdge(null); }}
  fitView
>
            <Background />
            <Controls />
            <MiniMap />
          </ReactFlow>
          {/* Панель свойств справа */}
{selectedNode && (
  <NodePropertiesPanel
    botId={botId}
    node={selectedNode}
    onClose={() => setSelectedNode(null)}
    onSave={(updated) => {
      setNodes(nds => nds.map(n => n.id === updated.id ? updated : n));
    }}
    onDelete={async (nodeId) => {
      if (!confirm('Удалить ноду?')) return;
      try {
        await nodesAPI.deleteNode(nodeId);
        setNodes(nds => nds.filter(n => n.id !== String(nodeId)));
        setSelectedNode(null);
      } catch (err) {
        alert('Ошибка удаления');
      }
    }}
    
    
  />
)}
{selectedEdge && (
  <EdgePropertiesPanel
    edge={selectedEdge}
    onClose={() => setSelectedEdge(null)}
    onSave={(updated) => {
      setEdges(eds => eds.map(e => e.id === updated.id ? updated : e));
    }}
    onDelete={async (edgeId) => {
      if (!confirm('Удалить связь?')) return;
      try {
        await nodesAPI.deleteEdge(edgeId);
        setEdges(eds => eds.filter(e => e.id !== String(edgeId)));
        setSelectedEdge(null);
      } catch (err) {
        alert('Ошибка удаления');
      }
    }}
  />
)}
        </main>
      </div>
    </div>
  );
}