import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('bizai_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    // A failed login is not an expired session, and customers on a public
    // chat page must never be sent to the owner login.
    const isLogin = err.config?.url === '/auth/login';
    const isPublicPage = window.location.pathname.startsWith('/c/');
    if (err.response?.status === 401 && !isLogin && !isPublicPage) {
      localStorage.removeItem('bizai_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export default api;
