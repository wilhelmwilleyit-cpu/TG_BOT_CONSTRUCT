'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, LogOut, Bot, Trash2, Settings, Play, Moon, Sun, Crown, Users, Sparkles,Shield, MessageSquare } from 'lucide-react';
import { botsAPI, plansAPI } from '@/lib/api';
import { useTheme } from '@/contexts/ThemeContext';



 import { ticketsAPI } from '@/lib/api';
  
export default function DashboardPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [bots, setBots] = useState<any[]>([]);
  const [planData, setPlanData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newBotName, setNewBotName] = useState('');
  const [newBotToken, setNewBotToken] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [botsData, planInfo] = await Promise.all([
        botsAPI.getAll(),
        plansAPI.getCurrent(),
      ]);
      setBots(Array.isArray(botsData) ? botsData : []);
      setPlanData(planInfo);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const createBot = async () => {
    if (!newBotName.trim() || !newBotToken.trim()) {
      alert('Заполните все поля');
      return;
    }
    try {
      await botsAPI.create(newBotName, newBotToken);
      setShowCreateModal(false);
      setNewBotName('');
      setNewBotToken('');
      await loadData();
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Ошибка создания бота';
      alert(msg);
    }
  };

  const deleteBot = async (botId: number) => {
    if (!confirm('Удалить бота? Это действие нельзя отменить.')) return;
    try {
      await botsAPI.delete(botId);
      await loadData();
    } catch (err) {
      alert('Ошибка удаления');
    }
  };

  const logout = () => {
    localStorage.removeItem('access_token');
    router.push('/');
  };

  const canCreateBot = () => {
    if (!planData) return false;
    return planData.usage.bots < planData.usage.bots_limit;
  };

  const planColors: Record<string, string> = {
    start: 'from-gray-500 to-gray-600',
    business: 'from-blue-500 to-purple-600',
    pro: 'from-yellow-500 to-orange-600',
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800 transition-colors duration-300">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-500 border-t-transparent mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Загрузка...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-blue-50 to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 transition-colors duration-300">
      {/* Header */}
      <header className="sticky top-0 z-50 backdrop-blur-xl bg-white/70 dark:bg-gray-900/70 border-b border-gray-200/50 dark:border-gray-700/50 shadow-lg">
  <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between">
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="w-9 h-9 sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
        <Bot className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
      </div>
      <div className="hidden sm:block">
        <h1 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-white">Bot Platform</h1>
        <p className="text-xs text-gray-500 dark:text-gray-400">Конструктор ботов</p>
      </div>
    </div>
    
    <div className="flex items-center gap-2 sm:gap-3">
      {/* Виджет тарифа — только на десктопе */}
      {planData && (
        <button
          onClick={() => router.push('/dashboard/plans')}
          className={`hidden sm:flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg sm:rounded-xl bg-gradient-to-r ${planColors[planData.plan.slug] || 'from-gray-500 to-gray-600'} text-white shadow-lg hover:shadow-xl transition-all hover:scale-105`}
        >
          <Crown className="w-4 h-4" />
          <span className="font-medium text-sm sm:text-base">{planData.plan.name}</span>
          <span className="text-xs opacity-80">
            {planData.usage.bots}/{planData.usage.bots_limit} ботов
          </span>
        </button>
      )}
      
      {/* Виджет тарифа — мобильный компактный */}
      {planData && (
        <button
          onClick={() => router.push('/dashboard/plans')}
          className={`sm:hidden flex items-center gap-1 px-2 py-1.5 rounded-lg bg-gradient-to-r ${planColors[planData.plan.slug] || 'from-gray-500 to-gray-600'} text-white text-xs`}
        >
          <Crown className="w-3.5 h-3.5" />
          <span className="font-medium">{planData.usage.bots}/{planData.usage.bots_limit}</span>
        </button>
      )}
      
      <button
        onClick={toggleTheme}
        className="p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-all duration-200"
        title={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
      >
        {theme === 'light' ? (
          <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-gray-700" />
        ) : (
          <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-500" />
        )}
      </button>
      
      {/* Кнопка админки */}
      <button
        onClick={() => router.push('/admin')}
        className="hidden sm:block p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-red-50 dark:bg-red-900/30 hover:bg-red-100 dark:hover:bg-red-900/50 transition-all duration-200"
        title="Админ-панель"
      >
        <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-red-600 dark:text-red-400" />
      </button>
        <button
  onClick={() => router.push('/dashboard/support')}
  className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg sm:rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-all duration-200 font-medium text-sm sm:text-base"
>
  
  <span className="hidden sm:inline">Поддержка</span>
</button>
      <button
        onClick={logout}
        className="flex items-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-lg sm:rounded-xl hover:bg-red-100 dark:hover:bg-red-900/50 transition-all duration-200 font-medium text-sm sm:text-base"
      >
        <LogOut className="w-4 h-4" />
        <span className="hidden sm:inline">Выйти</span>
      </button>
    </div>
  </div>
</header>
      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Карточки статистики */}
        {planData && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-200 dark:border-gray-700 shadow-lg">
              <div className="flex items-center justify-between mb-4">
                <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 rounded-xl flex items-center justify-center">
                  <Bot className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <span className="text-3xl font-bold text-gray-900 dark:text-white">{bots.length}</span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">Ботов создано</p>
              <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
                из {planData.usage.bots_limit} на тарифе
              </p>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-200 dark:border-gray-700 shadow-lg">
              <div className="flex items-center justify-between mb-4">
                <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 rounded-xl flex items-center justify-center">
                  <Play className="w-6 h-6 text-green-600 dark:text-green-400" />
                </div>
                <span className="text-3xl font-bold text-gray-900 dark:text-white">
                  {bots.filter(b => b.is_running).length}
                </span>
              </div>
              <p className="text-gray-600 dark:text-gray-400">Ботов запущено</p>
              <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
                работают прямо сейчас
              </p>
            </div>

            <div className="bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl p-6 text-white shadow-lg">
              <div className="flex items-center justify-between mb-4">
                <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <Crown className="w-8 h-8 opacity-50" />
              </div>
              <p className="font-bold text-lg">{planData.plan.name}</p>
              <p className="text-sm opacity-80 mb-3">{planData.plan.description}</p>
              {planData.subscription.expires_at ? (
                <p className="text-xs opacity-80">
                  Активен до {new Date(planData.subscription.expires_at).toLocaleDateString('ru-RU')}
                </p>
              ) : (
                <p className="text-xs opacity-80">Бессрочная подписка</p>
              )}
            </div>
          </div>
        )}

        {/* Заголовок с кнопкой создания */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">Мои боты</h2>
            <p className="text-gray-600 dark:text-gray-400">
              {bots.length} {bots.length === 1 ? 'бот' : bots.length < 5 ? 'бота' : 'ботов'}
            </p>
          </div>
          
          <button
            onClick={() => {
              if (!canCreateBot()) {
                alert(`Достигнут лимит ботов (${planData?.usage.bots_limit}). Обновите тариф.`);
                return;
              }
              setShowCreateModal(true);
            }}
            disabled={!canCreateBot()}
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-xl hover:from-blue-600 hover:to-purple-700 transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105 font-medium disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
          >
            <Plus className="w-5 h-5" />
            Создать бота
          </button>
        </div>

        {/* Сетка ботов */}
        {bots.length === 0 ? (
          <div className="text-center py-20">
            <div className="w-24 h-24 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-6">
              <Bot className="w-12 h-12 text-gray-400" />
            </div>
            <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
              Ботов пока нет
            </h3>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              Создайте своего первого бота за пару минут
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-6 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
            >
              Создать первого бота
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {bots.map((bot) => (
              <div
                key={bot.id}
                className="group bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 hover:shadow-2xl hover:scale-105 transition-all duration-300 cursor-pointer"
                onClick={() => router.push(`/dashboard/bot/${bot.id}/builder`)}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                    <Bot className="w-7 h-7 text-white" />
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                      bot.is_running
                        ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                        : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
                    }`}>
                      {bot.is_running ? '🟢 работает' : '⚪ остановлен'}
                    </span>
                    
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteBot(bot.id);
                      }}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-all opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2 truncate">
                  {bot.name}
                </h3>
                
                <div className="flex items-center gap-4 text-sm text-gray-500 dark:text-gray-400 mb-4">
                  <span>ID: {bot.id}</span>
                  <span>•</span>
                  <span>{bot.telegram_bot_token?.slice(0, 10)}...</span>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      router.push(`/dashboard/bot/${bot.id}/builder`);
                    }}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors font-medium"
                  >
                    <Settings className="w-4 h-4" />
                    Настроить
                  </button>
                  
                  {bot.is_running ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        botsAPI.stop(bot.id).then(() => loadData());
                      }}
                      className="px-4 py-2.5 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-xl hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                    >
                      <Play className="w-4 h-4 rotate-180" />
                    </button>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        botsAPI.start(bot.id).then(() => loadData());
                      }}
                      className="px-4 py-2.5 bg-green-50 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-xl hover:bg-green-100 dark:hover:bg-green-900/50 transition-colors"
                    >
                      <Play className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Модалка создания бота */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-gray-200 dark:border-gray-700">
            <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
              Создать нового бота
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Название бота
                </label>
                <input
                  type="text"
                  value={newBotName}
                  onChange={(e) => setNewBotName(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:text-white transition-all"
                  placeholder="Мой магазин"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Токен бота (от @BotFather)
                </label>
                <input
                  type="text"
                  value={newBotToken}
                  onChange={(e) => setNewBotToken(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:text-white font-mono text-sm transition-all"
                  placeholder="1234567890:ABCdefGHIjklMNOpqrsTUVwxyz"
                />
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={createBot}
                className="flex-1 px-6 py-3 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-xl hover:from-blue-600 hover:to-purple-700 transition-all shadow-lg font-medium"
              >
                Создать
              </button>
              <button
                onClick={() => setShowCreateModal(false)}
                className="flex-1 px-6 py-3 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors font-medium"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}