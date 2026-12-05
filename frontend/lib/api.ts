import axios from 'axios';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

// Создаём экземпляр axios
export const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Интерсептор: автоматически добавляем токен к каждому запросу
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// === Аутентификация ===
export const authAPI = {
  register: async (email: string, password: string) => {
    const response = await api.post('/users/register', { email, password });
    return response.data;
  },

  login: async (email: string, password: string) => {
    const response = await api.post('/users/login', { email, password });
    return response.data;
  },
};

// === Боты ===
export const botsAPI = {
  getAll: async () => {
    const response = await api.get('/bots/');
    return response.data;
  },

  create: async (name: string, telegram_bot_token: string) => {
    const response = await api.post('/bots/', { name, telegram_bot_token });
    return response.data;
  },

  get: async (botId: number) => {
    const response = await api.get(`/bots/${botId}`);
    return response.data;
  },

  delete: async (botId: number) => {
    const response = await api.delete(`/bots/${botId}`);
    return response.data;
  },

  start: async (botId: number) => {
    const response = await api.post(`/bots/${botId}/start`);
    return response.data;
  },

  stop: async (botId: number) => {
    const response = await api.post(`/bots/${botId}/stop`);
    return response.data;
  },
  
};
// === Тарифы ===
export const plansAPI = {
  getAll: async () => {
    const response = await api.get('/plans/');
    return response.data;
  },
  getCurrent: async () => {
    const response = await api.get('/plans/current');
    return response.data;
  },
  subscribe: async (planId: number, period: string = 'monthly') => {
    const response = await api.post('/plans/subscribe', { plan_id: planId, period });
    return response.data;
  },
  cancel: async () => {
    const response = await api.post('/plans/cancel');
    return response.data;
  },
};
export const referralsAPI = {
  getMyCode: async () => {
    const response = await api.get('/referrals/my-code');
    return response.data;
  },

  getStats: async () => {
    const response = await api.get('/referrals/my-stats');
    return response.data;
  },
};
// === Конструктор ===
export const constructorAPI = {
  // Экраны
  getScreens: async (botId: number) => {
    const response = await api.get(`/constructor/bots/${botId}/screens`);
    return response.data;
  },

  createScreen: async (botId: number, data: any) => {
    const response = await api.post(`/constructor/bots/${botId}/screens`, data);
    return response.data;
  },

  updateScreen: async (screenId: number, data: any) => {
    const response = await api.put(`/constructor/screens/${screenId}`, data);
    return response.data;
  },

  deleteScreen: async (screenId: number) => {
    const response = await api.delete(`/constructor/screens/${screenId}`);
    return response.data;
  },

  // Кнопки
  createButton: async (screenId: number, data: any) => {
    const response = await api.post(`/constructor/screens/${screenId}/buttons`, data);
    return response.data;
  },

  deleteButton: async (buttonId: number) => {
    const response = await api.delete(`/constructor/buttons/${buttonId}`);
    return response.data;
  },

  // Товары
  getProducts: async (botId: number) => {
    const response = await api.get(`/constructor/bots/${botId}/products`);
    return response.data;
  },

  createProduct: async (botId: number, data: any) => {
    const response = await api.post(`/constructor/bots/${botId}/products`, data);
    return response.data;
  },

  updateProduct: async (productId: number, data: any) => {
    const response = await api.put(`/constructor/products/${productId}`, data);
    return response.data;
  },

  deleteProduct: async (productId: number) => {
    const response = await api.delete(`/constructor/products/${productId}`);
    return response.data;
  },
};
export const nodesAPI = {
  getNodes: async (botId: number) => {
    const response = await api.get(`/nodes/bots/${botId}/nodes`);
    return response.data;
  },
  
  createNode: async (botId: number, data: any) => {
    const response = await api.post(`/nodes/bots/${botId}/nodes`, data);
    return response.data;
  },
  
  updateNode: async (nodeId: number, data: any) => {
    const response = await api.put(`/nodes/nodes/${nodeId}`, data);
    return response.data;
  },
  
  deleteNode: async (nodeId: number) => {
    const response = await api.delete(`/nodes/nodes/${nodeId}`);
    return response.data;
  },
  
  getEdges: async (botId: number) => {
    const response = await api.get(`/nodes/bots/${botId}/edges`);
    return response.data;
  },
  
  createEdge: async (botId: number, data: any) => {
    const response = await api.post(`/nodes/bots/${botId}/edges`, data);
    return response.data;
  },
    updateEdge: async (edgeId: number, data: any) => {
    const response = await api.put(`/nodes/edges/${edgeId}`, data);
    return response.data;
  },
  
  deleteEdge: async (edgeId: number) => {
    const response = await api.delete(`/nodes/edges/${edgeId}`);
    return response.data;
  },
  
  uploadFile: async (botId: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post(`/nodes/bots/${botId}/files`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
  
  getFiles: async (botId: number) => {
    const response = await api.get(`/nodes/bots/${botId}/files`);
    return response.data;
  },
};

// === НОВАЯ АРХИТЕКТУРА: БЛОКИ ===
export const blocksAPI = {
  getBlocks: async (botId: number) => {
    console.log('📋 GET /blocks/bots/' + botId);
    const response = await api.get(`/blocks/bots/${botId}`);
    return response.data;
  },

  createBlock: async (botId: number, data: any) => {
    console.log('➕ POST /blocks/bots/' + botId, data);
    const response = await api.post(`/blocks/bots/${botId}`, data);
    return response.data;
  },

  updateBlock: async (blockId: number, data: any) => {
    console.log('🔄 PUT /blocks/' + blockId, data);
    const response = await api.put(`/blocks/${blockId}`, data);
    return response.data;
  },

  deleteBlock: async (blockId: number) => {
    console.log('🗑️ DELETE /blocks/' + blockId);
    const response = await api.delete(`/blocks/${blockId}`);
    console.log('✅ DELETE ответ:', response.status, response.data);
    return response.data;
  },

  addElement: async (blockId: number, data: any) => {
    console.log('➕ POST /blocks/' + blockId + '/elements', data);
    const response = await api.post(`/blocks/${blockId}/elements`, data);
    return response.data;
  },

  updateElement: async (elementId: number, data: any) => {
    console.log('🔄 PUT /blocks/elements/' + elementId, data);
    const response = await api.put(`/blocks/elements/${elementId}`, data);
    return response.data;
  },

  deleteElement: async (elementId: number) => {
    console.log('🗑️ DELETE /blocks/elements/' + elementId);
    const response = await api.delete(`/blocks/elements/${elementId}`);
    return response.data;
  },

  getLinks: async (botId: number) => {
    const response = await api.get(`/blocks/bots/${botId}/links`);
    return response.data;
  },

  createLink: async (botId: number, data: any) => {
    const response = await api.post(`/blocks/bots/${botId}/links`, data);
    return response.data;
  },

  deleteLink: async (linkId: number) => {
    const response = await api.delete(`/blocks/links/${linkId}`);
    return response.data;
  },

  getVariables: async (botId: number) => {
    const response = await api.get(`/blocks/bots/${botId}/variables`);
    return response.data;
  },

  createVariable: async (botId: number, data: any) => {
    const response = await api.post(`/blocks/bots/${botId}/variables`, data);
    return response.data;
  },

  deleteVariable: async (variableId: number) => {
  const response = await api.delete(`/blocks/variables/${variableId}`);
  return response.data;
},

  uploadFile: async (botId: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post(`/nodes/bots/${botId}/files`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  getFiles: async (botId: number) => {
    const response = await api.get(`/nodes/bots/${botId}/files`);
    return response.data;
  },

};


export const adminAPI = {
  getStats: async () => {
    const response = await api.get('/admin/stats');
    return response.data;
  },

  getUsers: async (search?: string) => {
    const response = await api.get('/admin/users', {
      params: search ? { search } : {},
    });
    return response.data;
  },

  grantSubscription: async (userId: number, planId: number, days: number | null = 30) => {
    const response = await api.post('/admin/users/grant-subscription', {
      user_id: userId,
      plan_id: planId,
      days,
      reason: 'manual_payment',
    });
    return response.data;
  },

  cancelSubscription: async (userId: number) => {
    const response = await api.delete(`/admin/users/${userId}/subscription`);
    return response.data;
  },

  toggleAdmin: async (userId: number) => {
    const response = await api.put(`/admin/users/${userId}/toggle-admin`);
    return response.data;
  },

  getAllBots: async () => {
    const response = await api.get('/admin/bots');
    return response.data;
  },

  stopBot: async (botId: number) => {
    const response = await api.post(`/admin/bots/${botId}/stop`);
    return response.data;
  },

  stopAllBots: async () => {
    const response = await api.post('/admin/bots/stop-all');
    return response.data;
  },

  getPromoCodes: async () => {
    const response = await api.get('/admin/promo-codes');
    return response.data;
  },

  createPromoCode: async (data: any) => {
    const response = await api.post('/admin/promo-codes', data);
    return response.data;
  },

  deletePromoCode: async (promoId: number) => {
    const response = await api.delete(`/admin/promo-codes/${promoId}`);
    return response.data;
  },

  updatePlan: async (planId: number, data: any) => {
    const response = await api.put(`/admin/plans/${planId}`, null, { params: data });
    return response.data;
  },
  create: async (data: { subject: string; content: string; bot_id?: number; priority?: string }) => {
    const response = await api.post('/tickets/', data);
    return response.data;
  },

  getMyTickets: async () => {
    const response = await api.get('/tickets/my');
    return response.data;
  },

  getTicket: async (ticketId: number) => {
    const response = await api.get(`/tickets/${ticketId}`);
    return response.data;
  },

  addMessage: async (ticketId: number, content: string) => {
    const response = await api.post(`/tickets/${ticketId}/messages`, { content });
    return response.data;
  },

  // Админские
  getAll: async (status?: string) => {
    const response = await api.get('/tickets/admin/all', {
      params: status ? { status } : {},
    });
    return response.data;
  },

  updateStatus: async (ticketId: number, status: string) => {
    const response = await api.put(`/tickets/${ticketId}/status?status=${status}`);
    return response.data;
  },
  
};
export const ticketsAPI = {
  create: async (data: { subject: string; content: string; bot_id?: number; priority?: string }) => {
    const response = await api.post('/tickets/', data);
    return response.data;
  },

  getMyTickets: async () => {
    const response = await api.get('/tickets/my');
    return response.data;
  },

  getTicket: async (ticketId: number) => {
    const response = await api.get(`/tickets/${ticketId}`);
    return response.data;
  },

  addMessage: async (ticketId: number, content: string) => {
    const response = await api.post(`/tickets/${ticketId}/messages`, { content });
    return response.data;
  },

  getAll: async (status?: string) => {
    const response = await api.get('/tickets/admin/all', {
      params: status ? { status } : {},
    });
    return response.data;
  },
  
  updateStatus: async (ticketId: number, status: string) => {
    const response = await api.put(`/tickets/${ticketId}/status?status=${status}`);
    return response.data;
  },
  
};

