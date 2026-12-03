'use client';

import { useState } from 'react';
import { Bot, Zap, Shield, Palette, ShoppingBag, MessageSquare, ArrowRight, Check, Moon, Sun, Sparkles } from 'lucide-react';
import AuthModal from '@/components/AuthModal';
import { useTheme } from '@/contexts/ThemeContext';

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const openAuth = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  const features = [
    {
      icon: Palette,
      title: 'Визуальный конструктор',
      description: 'Создавайте ботов перетаскиванием блоков. Никакого кода — только творчество.',
      color: 'from-blue-500 to-cyan-500',
    },
    {
      icon: ShoppingBag,
      title: 'Магазины в Telegram',
      description: 'Принимайте заказы, оплаты и управляйте каталогом прямо в мессенджере.',
      color: 'from-purple-500 to-pink-500',
    },
    {
      icon: MessageSquare,
      title: 'Викторины и игры',
      description: 'Создавайте квизы, тесты и интерактивные сценарии для вовлечения аудитории.',
      color: 'from-green-500 to-emerald-500',
    },
    {
      icon: Zap,
      title: 'Автоматизация',
      description: 'Условия, переменные, таймеры — бот работает 24/7 без вашего участия.',
      color: 'from-orange-500 to-yellow-500',
    },
    {
      icon: Shield,
      title: 'Безопасность',
      description: 'Ваши данные защищены. Токены ботов хранятся в зашифрованном виде.',
      color: 'from-red-500 to-pink-500',
    },
    {
      icon: Sparkles,
      title: 'Без ограничений',
      description: 'Любые сценарии: от простых рассылок до сложных воронок продаж.',
      color: 'from-indigo-500 to-purple-500',
    },
  ];

  const pricing = [
    {
      name: 'Старт',
      price: '0 ₽',
      period: '/месяц',
      description: 'Для знакомства с платформой',
      features: ['1 бот', 'До 10 блоков', 'Базовые элементы', 'Поддержка в чате'],
      cta: 'Начать бесплатно',
      popular: false,
    },
    {
      name: 'Бизнес',
      price: '990 ₽',
      period: '/месяц',
      description: 'Для малого бизнеса',
      features: ['5 ботов', 'Неограниченные блоки', 'Все элементы', 'Приём оплат', 'Приоритетная поддержка'],
      cta: 'Выбрать тариф',
      popular: true,
    },
    {
      name: 'Про',
      price: '2 990 ₽',
      period: '/месяц',
      description: 'Для агентств и крупных проектов',
      features: ['Безлимит ботов', 'Белая маркировка', 'API доступ', 'Персональный менеджер', 'Обучение команды'],
      cta: 'Связаться с нами',
      popular: false,
    },
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-gray-900 transition-colors duration-300">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-40 backdrop-blur-xl bg-white/80 dark:bg-gray-900/80 border-b border-gray-200/50 dark:border-gray-700/50">
  <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between">
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="w-9 h-9 sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
        <Bot className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
      </div>
      <span className="text-lg sm:text-xl font-bold text-gray-900 dark:text-white">
        Bot Platform
      </span>
    </div>

    <div className="flex items-center gap-2 sm:gap-3">
      <button
        onClick={toggleTheme}
        className="p-2 sm:p-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-all"
        title={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
      >
        {theme === 'light' ? (
          <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-gray-700" />
        ) : (
          <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-500" />
        )}
      </button>

      <button
        onClick={() => openAuth('login')}
        className="hidden sm:block px-4 py-2 text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white font-medium transition-colors"
      >
        Войти
      </button>

      <button
        onClick={() => openAuth('register')}
        className="px-3 sm:px-5 py-2 sm:py-2.5 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-lg sm:rounded-xl hover:from-blue-600 hover:to-purple-700 transition-all shadow-lg font-medium text-sm sm:text-base"
      >
        <span className="sm:hidden">Старт</span>
        <span className="hidden sm:inline">Начать бесплатно</span>
      </button>
    </div>
  </div>
</header>
      {/* Hero */}
      <section className="pt-32 pb-20 px-6 bg-gradient-to-b from-blue-50 via-white to-white dark:from-gray-800 dark:via-gray-900 dark:to-gray-900">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded-full text-sm font-medium mb-6">
            <Sparkles className="w-4 h-4" />
            Конструктор нового поколения
          </div>

          <h1 className="text-5xl md:text-6xl font-bold text-gray-900 dark:text-white mb-6 leading-tight">
            Создавайте{' '}
            <span className="bg-gradient-to-r from-blue-500 to-purple-600 bg-clip-text text-transparent">
              Telegram ботов
            </span>
            <br />
            без кода
          </h1>

          <p className="text-xl text-gray-600 dark:text-gray-400 mb-10 max-w-2xl mx-auto">
            Визуальный конструктор для магазинов, викторин, рассылок и автоматизации. 
            Запустите первого бота за 5 минут.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              onClick={() => openAuth('register')}
              className="group px-8 py-4 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-xl hover:from-blue-600 hover:to-purple-700 transition-all shadow-xl hover:shadow-2xl hover:scale-105 font-semibold text-lg flex items-center gap-2"
            >
              Создать бота бесплатно
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </button>

            <button
              onClick={() => openAuth('login')}
              className="px-8 py-4 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-xl border-2 border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-600 transition-all font-semibold text-lg"
            >
              У меня есть аккаунт
            </button>
          </div>

          <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
            Без карты • Без обязательств • Отмена в любой момент
          </p>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 px-6 bg-gray-50 dark:bg-gray-800/50">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">
              Всё для создания идеального бота
            </h2>
            <p className="text-xl text-gray-600 dark:text-gray-400">
              Мощные инструменты в простом интерфейсе
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature, i) => (
              <div
                key={i}
                className="group p-8 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 hover:shadow-2xl hover:scale-105 transition-all duration-300"
              >
                <div className={`w-14 h-14 bg-gradient-to-br ${feature.color} rounded-xl flex items-center justify-center mb-6 shadow-lg group-hover:scale-110 transition-transform`}>
                  <feature.icon className="w-7 h-7 text-white" />
                </div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-3">{feature.title}</h3>
                <p className="text-gray-600 dark:text-gray-400">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">
              Простые и честные тарифы
            </h2>
            <p className="text-xl text-gray-600 dark:text-gray-400">
              Начните бесплатно, растите вместе с нами
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {pricing.map((plan, i) => (
              <div
                key={i}
                className={`relative p-8 rounded-2xl border-2 transition-all duration-300 hover:scale-105 ${
                  plan.popular
                    ? 'bg-gradient-to-b from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 border-blue-500 shadow-2xl'
                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:shadow-xl'
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-gradient-to-r from-blue-500 to-purple-600 text-white text-sm font-medium rounded-full shadow-lg">
                    Популярный
                  </div>
                )}

                <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">{plan.name}</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{plan.description}</p>

                <div className="flex items-baseline gap-1 mb-6">
                  <span className="text-4xl font-bold text-gray-900 dark:text-white">{plan.price}</span>
                  <span className="text-gray-500 dark:text-gray-400">{plan.period}</span>
                </div>

                <ul className="space-y-3 mb-8">
                  {plan.features.map((feature, j) => (
                    <li key={j} className="flex items-center gap-3 text-gray-700 dark:text-gray-300">
                      <Check className="w-5 h-5 text-green-500 flex-shrink-0" />
                      {feature}
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() => openAuth('register')}
                  className={`w-full py-3 rounded-xl font-medium transition-all ${
                    plan.popular
                      ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white hover:from-blue-600 hover:to-purple-700 shadow-lg'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white hover:bg-gray-200 dark:hover:bg-gray-600'
                  }`}
                >
                  {plan.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-6 bg-gradient-to-r from-blue-600 to-purple-600">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-4xl font-bold text-white mb-6">
            Готовы создать своего первого бота?
          </h2>
          <p className="text-xl text-blue-100 mb-8">
            Присоединяйтесь к тысячам предпринимателей, которые уже автоматизировали свой бизнес
          </p>
          <button
            onClick={() => openAuth('register')}
            className="px-10 py-4 bg-white text-blue-600 rounded-xl hover:bg-blue-50 transition-all shadow-2xl font-semibold text-lg hover:scale-105"
          >
            Начать бесплатно
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 bg-gray-900 text-gray-400">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <span className="font-semibold text-white">Bot Platform</span>
          </div>
          <p className="text-sm">© 2026 Bot Platform. Все права защищены.</p>
          <div className="flex gap-6 text-sm">
            <a href="#" className="hover:text-white transition-colors">Условия</a>
            <a href="#" className="hover:text-white transition-colors">Конфиденциальность</a>
            <a href="#" className="hover:text-white transition-colors">Поддержка</a>
          </div>
        </div>
      </footer>

      {/* Auth Modal */}
      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        initialMode={authMode}
      />
    </div>
  );
}