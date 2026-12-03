'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Crown, Sparkles } from 'lucide-react';
import { plansAPI } from '@/lib/api';

export default function PlansPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<any[]>([]);
  const [currentPlan, setCurrentPlan] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [promoCode, setPromoCode] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [plansData, currentData] = await Promise.all([
        plansAPI.getAll(),
        plansAPI.getCurrent(),
      ]);
      setPlans(plansData);
      setCurrentPlan(currentData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const subscribe = async (planId: number) => {
    try {
      await plansAPI.subscribe(planId, promoCode || undefined);
      alert('✅ Тариф активирован!');
      await loadData();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Ошибка подписки');
    }
  };

  const planStyles: Record<string, { gradient: string; icon: any }> = {
    start: { gradient: 'from-gray-500 to-gray-600', icon: Sparkles },
    business: { gradient: 'from-blue-500 to-purple-600', icon: Crown },
    pro: { gradient: 'from-yellow-500 to-orange-600', icon: Crown },
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-blue-50 to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 p-6">
      <div className="max-w-5xl mx-auto">
        <button
          onClick={() => router.push('/dashboard')}
          className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-8 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          Назад в дашборд
        </button>

        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">
            Выберите тариф
          </h1>
          <p className="text-xl text-gray-600 dark:text-gray-400">
            Начните бесплатно и растите вместе с нами
          </p>
        </div>

        {/* Промокод */}
        <div className="max-w-md mx-auto mb-8">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value)}
            placeholder="Промокод (необязательно)"
            className="w-full px-4 py-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-blue-500 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {plans.map((plan) => {
            const style = planStyles[plan.slug] || planStyles.start;
            const isCurrent = currentPlan?.plan?.slug === plan.slug;
            const isPopular = plan.slug === 'business';

            return (
              <div
                key={plan.id}
                className={`relative p-8 rounded-2xl border-2 transition-all duration-300 hover:scale-105 ${
                  isCurrent
                    ? 'bg-gradient-to-b from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 border-blue-500 shadow-2xl'
                    : isPopular
                    ? 'bg-white dark:bg-gray-800 border-purple-500 shadow-xl'
                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:shadow-xl'
                }`}
              >
                {isCurrent && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-gradient-to-r from-blue-500 to-purple-600 text-white text-sm font-medium rounded-full shadow-lg">
                    Ваш тариф
                  </div>
                )}

                {isPopular && !isCurrent && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-purple-600 text-white text-sm font-medium rounded-full shadow-lg">
                    Популярный
                  </div>
                )}

                <div className={`w-14 h-14 bg-gradient-to-br ${style.gradient} rounded-xl flex items-center justify-center mb-6 shadow-lg`}>
                  <style.icon className="w-8 h-8 text-white" />
                </div>

                <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                  {plan.name}
                </h3>
                <p className="text-gray-600 dark:text-gray-400 mb-6">{plan.description}</p>

                <div className="flex items-baseline gap-1 mb-6">
                  <span className="text-4xl font-bold text-gray-900 dark:text-white">
                    {plan.price_monthly === 0 ? 'Бесплатно' : `${plan.price_monthly} ₽`}
                  </span>
                  {plan.price_monthly > 0 && (
                    <span className="text-gray-500 dark:text-gray-400">/мес</span>
                  )}
                </div>

                <ul className="space-y-3 mb-8">
                  <li className="flex items-center gap-3 text-gray-700 dark:text-gray-300">
                    <Check className="w-5 h-5 text-green-500 flex-shrink-0" />
                    {plan.max_bots === 999 ? 'Безлимит ботов' : `${plan.max_bots} бот${plan.max_bots === 1 ? '' : plan.max_bots < 5 ? 'а' : 'ов'}`}
                  </li>
                  <li className="flex items-center gap-3 text-gray-700 dark:text-gray-300">
                    <Check className="w-5 h-5 text-green-500 flex-shrink-0" />
                    {plan.max_blocks_per_bot === 999 ? 'Безлимит блоков' : `${plan.max_blocks_per_bot} блоков на бота`}
                  </li>
                  <li className="flex items-center gap-3 text-gray-700 dark:text-gray-300">
                    <Check className="w-5 h-5 text-green-500 flex-shrink-0" />
                    {plan.allowed_elements.length} типов элементов
                  </li>
                  {plan.slug !== 'start' && (
                    <>
                      <li className="flex items-center gap-3 text-gray-700 dark:text-gray-300">
                        <Check className="w-5 h-5 text-green-500 flex-shrink-0" />
                        Приём оплат
                      </li>
                      <li className="flex items-center gap-3 text-gray-700 dark:text-gray-300">
                        <Check className="w-5 h-5 text-green-500 flex-shrink-0" />
                        Приоритетная поддержка
                      </li>
                    </>
                  )}
                </ul>

                <button
                  onClick={() => !isCurrent && subscribe(plan.id)}
                  disabled={isCurrent}
                  className={`w-full py-3 rounded-xl font-medium transition-all ${
                    isCurrent
                      ? 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-blue-500 to-purple-600 text-white hover:from-blue-600 hover:to-purple-700 shadow-lg'
                  }`}
                >
                  {isCurrent ? 'Активен' : plan.price_monthly === 0 ? 'Выбрать бесплатно' : `Выбрать за ${plan.price_monthly} ₽`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
