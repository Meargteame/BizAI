import axios from 'axios';
import { rememberPlace } from './lastPlace';
import { previewMode } from './preview';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

if (process.env.NODE_ENV === 'development' && previewMode) {
  api.defaults.adapter = async (config) => (await import('@/dev/sampleApi')).default(config);
}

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
    // The first check of an old session must not leave a public page, such as
    // a password reset link. Protected pages go to the login by themselves.
    const isLogin = ['/auth/login', '/auth/me'].includes(err.config?.url);
    const isPublicPage = /^\/(c|shop)\//.test(window.location.pathname);
    if (err.response?.status === 401 && !isLogin && !isPublicPage) {
      localStorage.removeItem('bizai_token');
      rememberPlace();
      window.location.href = '/login?problem=ended';
    }
    return Promise.reject(err);
  }
);

export default api;
