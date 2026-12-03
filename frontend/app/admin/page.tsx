'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
  ArrowLeft, Users, Bot, Crown, Tag, BarChart3, 
  Play, Square, Trash2, Shield, UserPlus, Copy, Check,
  MessageSquare, Clock, AlertCircle, CheckCircle as CheckCircleIcon
} from 'lucide-react';
import { adminAPI, plansAPI, ticketsAPI } from '@/lib/api';

type Tab = 'stats' | 'users' | 'bots' | 'promo' | 'plans' | 'tickets';

const statusConfig: Record<string, { label: string; color: string; icon: any }> = {
  open: { label: 'Открыт', color: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400', icon: AlertCircle },
  in_progress: { label: 'В работе', color: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400', icon: Clock },
  resolved: { label: 'Решён', color: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400', icon: CheckCircleIcon },
  closed: { label: 'Закрыт', color: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400', icon: CheckCircleIcon },
};

export default function AdminPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>('stats');
  
  const [stats, setStats] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [plans, setPlans] = useState<any[]>([]);
  const [grantModal, setGrantModal] = useState<any>(null);
  const [bots, setBots] = useState<any[]>([]);
  const [promoCodes, setPromoCodes] = useState<any[]>([]);
  const [newPromo, setNewPromo] = useState({ code: '', days: 30, max_uses: 1 });
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [editingPlan, setEditingPlan] = useState<any>(null);
  const [planForm, setPlanForm] = useState({ name: '', price_monthly: 0, max_bots: 1, max_blocks_per_bot: 10 });
  const [tickets, setTickets] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [newAdminMessage, setNewAdminMessage] = useState('');
  const [ticketsFilter, setTicketsFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    try {
      const [statsData, usersData, botsData, promoData, plansData, ticketsData] = await Promise.all([
        adminAPI.getStats(),
        adminAPI.getUsers(),
        adminAPI.getAllBots(),
        adminAPI.getPromoCodes(),
        plansAPI.getAll(),
        ticketsAPI.getAll(),
      ]);
      setStats(statsData);
      setUsers(usersData);
      setBots(botsData);
      setPromoCodes(promoData);
      setPlans(plansData);
      setTickets(ticketsData);
    } catch (err: any) {
      if (err.response?.status === 403) {
        alert('Доступ только для администраторов');
        router.push('/dashboard');
        return;
      }
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const searchUsers = async () => {
    const data = await adminAPI.getUsers(userSearch);
    setUsers(data);
  };

  const handleGrantSubscription = async () => {
    if (!grantModal) return;
    try {
      await adminAPI.grantSubscription(
        grantModal.user.id,
        grantModal.planId,
        grantModal.days
      );
      alert('✅ Подписка назначена');
      setGrantModal(null);
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const handleCancelSubscription = async (userId: number) => {
    if (!confirm('Отменить подписку и вернуть на бесплатный тариф?')) return;
    try {
      await adminAPI.cancelSubscription(userId);
      alert('✅ Подписка отменена');
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const handleToggleAdmin = async (userId: number) => {
    if (!confirm('Изменить права администратора?')) return;
    try {
      await adminAPI.toggleAdmin(userId);
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const handleStopBot = async (botId: number) => {
    try {
      await adminAPI.stopBot(botId);
      alert('✅ Бот остановлен');
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const handleStopAllBots = async () => {
    if (!confirm('Остановить ВСЕХ ботов на платформе?')) return;
    try {
      const result = await adminAPI.stopAllBots();
      alert(result.message);
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const handleCreatePromo = async () => {
    try {
      await adminAPI.createPromoCode({
        code: newPromo.code || undefined,
        discount_type: 'free_days',
        discount_value: newPromo.days,
        max_uses: newPromo.max_uses,
        valid_days: 90,
      });
      setNewPromo({ code: '', days: 30, max_uses: 1 });
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка создания промокода');
    }
  };

  const handleDeletePromo = async (promoId: number) => {
    if (!confirm('Удалить промокод?')) return;
    try {
      await adminAPI.deletePromoCode(promoId);
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const openTicket = async (ticketId: number) => {
    try {
      const data = await ticketsAPI.getTicket(ticketId);
      setSelectedTicket(data);
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const sendAdminMessage = async () => {
    if (!newAdminMessage.trim() || !selectedTicket) return;
    try {
      await ticketsAPI.addMessage(selectedTicket.ticket.id, newAdminMessage);
      setNewAdminMessage('');
      await openTicket(selectedTicket.ticket.id);
      await loadAll();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const updateTicketStatus = async (status: string) => {
    if (!selectedTicket) return;
    try {
      await ticketsAPI.updateStatus(selectedTicket.ticket.id, status);
      alert('✅ Статус обновлён');
      await loadAll();
      setSelectedTicket(null);
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(text);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const formatDate = (date: string | null) => {
    if (!date) return '∞ бессрочно';
    return new Date(date).toLocaleDateString('ru-RU');
  };

  const filteredTickets = ticketsFilter 
    ? tickets.filter(t => t.status === ticketsFilter)
    : tickets;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: any; badge?: number }[] = [
    { id: 'stats', label: 'Статистика', icon: BarChart3 },
    { id: 'users', label: 'Пользователи', icon: Users },
    { id: 'bots', label: 'Боты', icon: Bot },
    { 
      id: 'tickets', 
      label: 'Тикеты', 
      icon: MessageSquare,
      badge: tickets.filter(t => t.status === 'open' || t.status === 'in_progress').length 
    },
    { id: 'promo', label: 'Промокоды', icon: Tag },
    { id: 'plans', label: 'Тарифы', icon: Crown },
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <header className="bg-gray-900 text-white border-b border-gray-700">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push('/dashboard')}
              className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-xl font-bold flex items-center gap-2">
                <Shield className="w-5 h-5" />
                Админ-панель
              </h1>
              <p className="text-xs text-gray-400">Управление платформой</p>
            </div>
          </div>
          
          <button
            onClick={handleStopAllBots}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg transition-colors text-sm font-medium"
          >
            <Square className="w-4 h-4" />
            Остановить всех ботов
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-6">
        <div className="flex gap-2 mb-6 flex-wrap">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium transition-all ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white shadow-lg'
                  : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="ml-1 px-2 py-0.5 bg-red-500 text-white text-xs rounded-full">
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Статистика */}
        {activeTab === 'stats' && stats && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-200 dark:border-gray-700">
              <div className="flex items-center justify-between mb-4">
                <Users className="w-8 h-8 text-blue-500" />
                <span className="text-3xl font-bold text-gray-900 dark:text-white">{stats.users.total}</span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">Пользователей</p>
            </div>
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-200 dark:border-gray-700">
              <div className="flex items-center justify-between mb-4">
                <Bot className="w-8 h-8 text-purple-500" />
                <span className="text-3xl font-bold text-gray-900 dark:text-white">{stats.bots.total}</span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">Ботов ({stats.bots.active} активных)</p>
            </div>
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-200 dark:border-gray-700">
              <div className="flex items-center justify-between mb-4">
                <BarChart3 className="w-8 h-8 text-green-500" />
                <span className="text-3xl font-bold text-gray-900 dark:text-white">{stats.content.blocks}</span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">Блоков ({stats.content.elements} элементов)</p>
            </div>
            <div className="bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl p-6 text-white">
              <div className="flex items-center justify-between mb-4">
                <Crown className="w-8 h-8" />
                <span className="text-3xl font-bold">{stats.subscriptions.paid}</span>
              </div>
              <p className="opacity-80">Платных подписок (из {stats.subscriptions.active} активных)</p>
            </div>
          </div>
        )}

        {/* Пользователи */}
        {activeTab === 'users' && (
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="p-4 border-b border-gray-200 dark:border-gray-700">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && searchUsers()}
                  placeholder="Поиск по email..."
                  className="flex-1 px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                />
                <button onClick={searchUsers} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                  Найти
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-900">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ID</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Email</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Тариф</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Ботов</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Регистрация</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {users.map((user) => (
                    <tr key={user.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
                      <td className="px-6 py-4 text-sm text-gray-500">{user.id}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-900 dark:text-white">{user.email}</span>
                          {user.is_admin && (
                            <span className="px-2 py-0.5 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-full text-xs">admin</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {user.subscription ? (
                          <div>
                            <span className="text-sm font-medium text-gray-900 dark:text-white">{user.subscription.plan_name}</span>
                            <div className="text-xs text-gray-500">до {formatDate(user.subscription.expires_at)}</div>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400">Нет подписки</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">{user.bots_count}</td>
                      <td className="px-6 py-4 text-sm text-gray-500">{formatDate(user.created_at)}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setGrantModal({ user, planId: plans[1]?.id, days: 30 })}
                            className="p-2 bg-green-50 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-lg hover:bg-green-100"
                            title="Назначить подписку"
                          >
                            <UserPlus className="w-4 h-4" />
                          </button>
                          {user.subscription && user.subscription.plan_name !== 'Старт' && (
                            <button
                              onClick={() => handleCancelSubscription(user.id)}
                              className="p-2 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-100"
                              title="Отменить подписку"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleToggleAdmin(user.id)}
                            className={`p-2 rounded-lg ${user.is_admin ? 'bg-red-50 dark:bg-red-900/30 text-red-600' : 'bg-blue-50 dark:bg-blue-900/30 text-blue-600'}`}
                            title={user.is_admin ? 'Забрать права админа' : 'Сделать админом'}
                          >
                            <Shield className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Боты */}
        {activeTab === 'bots' && (
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-900">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ID</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Название</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Владелец</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Статус</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {bots.map((bot) => (
                    <tr key={bot.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
                      <td className="px-6 py-4 text-sm text-gray-500">{bot.id}</td>
                      <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">{bot.name}</td>
                      <td className="px-6 py-4 text-sm text-gray-500">{bot.owner_email}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                          bot.is_running
                            ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                            : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
                        }`}>
                          {bot.is_running ? '🟢 работает' : '⚪ остановлен'}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => router.push(`/dashboard/bot/${bot.id}/builder?admin=true`)}
                            className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                              <polyline points="15 3 21 3 21 9"></polyline>
                              <line x1="10" y1="14" x2="21" y2="3"></line>
                            </svg>
                            Открыть
                          </button>
                          {bot.is_running && (
                            <button
                              onClick={() => handleStopBot(bot.id)}
                              className="flex items-center gap-1 px-3 py-1.5 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-100 text-sm"
                            >
                              <Square className="w-3.5 h-3.5" />
                              Стоп
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Тикеты */}
        {activeTab === 'tickets' && (
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            {/* Фильтры */}
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex gap-2 flex-wrap">
              <button
                onClick={() => setTicketsFilter('')}
                className={`px-3 py-1.5 rounded-lg text-sm ${
                  ticketsFilter === '' ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                }`}
              >
                Все ({tickets.length})
              </button>
              {Object.entries(statusConfig).map(([status, config]) => {
                const count = tickets.filter(t => t.status === status).length;
                return (
                  <button
                    key={status}
                    onClick={() => setTicketsFilter(status)}
                    className={`px-3 py-1.5 rounded-lg text-sm ${
                      ticketsFilter === status ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {config.label} ({count})
                  </button>
                );
              })}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-900">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ID</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Тема</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Пользователь</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Статус</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Приоритет</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Сообщений</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                        Тикетов нет
                      </td>
                    </tr>
                  ) : filteredTickets.map((ticket) => {
                    const config = statusConfig[ticket.status] || statusConfig.open;
                    return (
                      <tr key={ticket.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
                        <td className="px-6 py-4 text-sm text-gray-500">{ticket.id}</td>
                        <td className="px-6 py-4">
                          <div className="text-sm font-medium text-gray-900 dark:text-white">{ticket.subject}</div>
                          {ticket.bot_name && (
                            <div className="text-xs text-gray-500">🤖 {ticket.bot_name}</div>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500">{ticket.user_email}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${config.color}`}>
                            {config.label}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`text-xs font-medium ${
                            ticket.priority === 'urgent' ? 'text-red-600 dark:text-red-400 font-bold' :
                            ticket.priority === 'high' ? 'text-orange-600 dark:text-orange-400' :
                            ticket.priority === 'low' ? 'text-gray-500' :
                            'text-gray-700 dark:text-gray-300'
                          }`}>
                            {ticket.priority === 'urgent' ? '🔥 Срочный' :
                             ticket.priority === 'high' ? '⚠️ Высокий' :
                             ticket.priority === 'low' ? '📎 Низкий' : '📌 Обычный'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500">{ticket.messages_count}</td>
                        <td className="px-6 py-4">
                          <button
                            onClick={() => openTicket(ticket.id)}
                            className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                          >
                            Открыть чат
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Промокоды */}
        {activeTab === 'promo' && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Создать промокод</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input
                  type="text"
                  value={newPromo.code}
                  onChange={(e) => setNewPromo({...newPromo, code: e.target.value.toUpperCase()})}
                  placeholder="Код (или авто)"
                  className="px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                />
                <input
                  type="number"
                  value={newPromo.days}
                  onChange={(e) => setNewPromo({...newPromo, days: Number(e.target.value)})}
                  placeholder="Дней бесплатно"
                  className="px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                />
                <input
                  type="number"
                  value={newPromo.max_uses}
                  onChange={(e) => setNewPromo({...newPromo, max_uses: Number(e.target.value)})}
                  placeholder="Макс. использований"
                  className="px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                />
                <button onClick={handleCreatePromo} className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium">
                  Создать
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50 dark:bg-gray-900">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Код</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Бонус</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Использовано</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Действует до</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Действия</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {promoCodes.map((promo) => (
                      <tr key={promo.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <code className="text-sm font-mono bg-gray-100 dark:bg-gray-900 px-2 py-1 rounded">{promo.code}</code>
                            <button onClick={() => copyToClipboard(promo.code)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded">
                              {copiedCode === promo.code ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4 text-gray-400" />}
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-900 dark:text-white">{promo.discount_value} дней</td>
                        <td className="px-6 py-4 text-sm text-gray-500">{promo.current_uses} / {promo.max_uses}</td>
                        <td className="px-6 py-4 text-sm text-gray-500">{formatDate(promo.valid_until)}</td>
                        <td className="px-6 py-4">
                          <button onClick={() => handleDeletePromo(promo.id)} className="p-2 bg-red-50 dark:bg-red-900/30 text-red-600 rounded-lg hover:bg-red-100">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Тарифы */}
        {activeTab === 'plans' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((plan) => (
              <div key={plan.id} className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold text-gray-900 dark:text-white">{plan.name}</h3>
                  <span className="text-lg font-bold text-blue-600 dark:text-blue-400">
                    {plan.price_monthly === 0 ? 'Бесплатно' : `${plan.price_monthly} ₽/мес`}
                  </span>
                </div>
                <div className="space-y-3 mb-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-400">Лимит ботов:</span>
                    <span className="font-medium text-gray-900 dark:text-white">{plan.max_bots === 999 ? '∞' : plan.max_bots}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-400">Лимит блоков:</span>
                    <span className="font-medium text-gray-900 dark:text-white">{plan.max_blocks_per_bot === 999 ? '∞' : plan.max_blocks_per_bot}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-400">Элементов:</span>
                    <span className="font-medium text-gray-900 dark:text-white">{plan.allowed_elements.length} типов</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 mb-4">
                  {plan.allowed_elements.map((el: string) => (
                    <span key={el} className="px-2 py-0.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded text-xs">{el}</span>
                  ))}
                </div>
                <button
                  onClick={() => {
                    setEditingPlan(plan);
                    setPlanForm({ 
                      name: plan.name, 
                      price_monthly: plan.price_monthly, 
                      max_bots: plan.max_bots, 
                      max_blocks_per_bot: plan.max_blocks_per_bot 
                    });
                  }}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium text-sm"
                >
                  Редактировать
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Модалка подписки */}
      {grantModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4">Назначить подписку</h3>
            <p className="text-gray-600 dark:text-gray-400 mb-4">Пользователь: <strong>{grantModal.user.email}</strong></p>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Тариф</label>
                <select
                  value={grantModal.planId}
                  onChange={(e) => setGrantModal({...grantModal, planId: Number(e.target.value)})}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                >
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} {plan.price_monthly > 0 ? `(${plan.price_monthly} ₽)` : '(бесплатно)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Длительность (дней)</label>
                <input
                  type="number"
                  value={grantModal.days || ''}
                  onChange={(e) => setGrantModal({...grantModal, days: Number(e.target.value) || null})}
                  placeholder="Оставьте пустым для бессрочной"
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={() => setGrantModal({...grantModal, days: 30})} className="flex-1 px-3 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 text-sm">30 дней</button>
                <button onClick={() => setGrantModal({...grantModal, days: 365})} className="flex-1 px-3 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 text-sm">1 год</button>
                <button onClick={() => setGrantModal({...grantModal, days: null})} className="flex-1 px-3 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 text-sm">∞</button>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={handleGrantSubscription} className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium">Назначить</button>
              <button onClick={() => setGrantModal(null)} className="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200">Отмена</button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка редактирования тарифа */}
      {editingPlan && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4">Редактировать тариф: {editingPlan.name}</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Название</label>
                <input
                  type="text"
                  value={planForm.name}
                  onChange={(e) => setPlanForm({...planForm, name: e.target.value})}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Цена (₽/мес)</label>
                <input
                  type="number"
                  value={planForm.price_monthly}
                  onChange={(e) => setPlanForm({...planForm, price_monthly: Number(e.target.value)})}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Лимит ботов</label>
                  <input
                    type="number"
                    value={planForm.max_bots}
                    onChange={(e) => setPlanForm({...planForm, max_bots: Number(e.target.value)})}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Лимит блоков</label>
                  <input
                    type="number"
                    value={planForm.max_blocks_per_bot}
                    onChange={(e) => setPlanForm({...planForm, max_blocks_per_bot: Number(e.target.value)})}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                  />
                </div>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={async () => {
                  try {
                    await adminAPI.updatePlan(editingPlan.id, planForm);
                    alert('✅ Тариф обновлён');
                    setEditingPlan(null);
                    await loadAll();
                  } catch (err: any) {
                    alert(err.response?.data?.detail || 'Ошибка');
                  }
                }}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
              >
                Сохранить
              </button>
              <button onClick={() => setEditingPlan(null)} className="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200">Отмена</button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка чата тикета */}
      {selectedTicket && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col">
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
              <div className="flex-1">
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">{selectedTicket.ticket.subject}</h3>
                <div className="flex items-center gap-3 mt-1">
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    👤 {selectedTicket.ticket.user_email}
                    {selectedTicket.ticket.bot_name && ` • 🤖 ${selectedTicket.ticket.bot_name}`}
                  </p>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusConfig[selectedTicket.ticket.status]?.color}`}>
                    {statusConfig[selectedTicket.ticket.status]?.label}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedTicket(null)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
              >
                ✕
              </button>
            </div>

            {/* Изменение статуса */}
            <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex gap-2 flex-wrap">
              <span className="text-sm text-gray-500 dark:text-gray-400 self-center">Статус:</span>
              {Object.entries(statusConfig).map(([status, config]) => (
                <button
                  key={status}
                  onClick={() => updateTicketStatus(status)}
                  disabled={selectedTicket.ticket.status === status}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedTicket.ticket.status === status
                      ? `${config.color} ring-2 ring-offset-1 ring-blue-500`
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200'
                  }`}
                >
                  {config.label}
                </button>
              ))}
            </div>

            {/* Сообщения */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {selectedTicket.messages.map((msg: any) => (
                <div key={msg.id} className={`flex ${msg.is_admin_message ? 'justify-start' : 'justify-end'}`}>
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2 ${
                      msg.is_admin_message
                        ? 'bg-blue-100 dark:bg-blue-900/30 text-gray-900 dark:text-white'
                        : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white'
                    }`}
                  >
                    <div className="text-xs opacity-70 mb-1">
                      {msg.is_admin_message ? '🛡️ Поддержка' : `👤 ${msg.sender_email}`} • {new Date(msg.created_at).toLocaleString('ru-RU')}
                    </div>
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  </div>
                </div>
              ))}
            </div>

            {selectedTicket.ticket.status !== 'closed' && (
              <div className="p-4 border-t border-gray-200 dark:border-gray-700 flex gap-2">
                <input
                  type="text"
                  value={newAdminMessage}
                  onChange={(e) => setNewAdminMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && sendAdminMessage()}
                  className="flex-1 px-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg dark:text-white"
                  placeholder="Ответьте пользователю..."
                />
                <button
                  onClick={sendAdminMessage}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
                >
                  Отправить
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}