'use client';

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '@/lib/api';
import { endPreview, previewMode } from '@/lib/preview';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      if (data.success) {
        setUser(data.data.user);
        setBusiness(data.data.business);
      }
    } catch (err) {
      setUser(null);
      setBusiness(null);
      // Keep the session through a temporary network or server problem.
      if (err.response?.status === 401) localStorage.removeItem('bizai_token');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('bizai_token');
    if (token || previewMode) {
      fetchMe();
    } else {
      setLoading(false);
    }
  }, [fetchMe]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    if (data.success) {
      localStorage.setItem('bizai_token', data.data.token);
      // Load the business before the user counts as signed in. Otherwise the
      // route guard sees "no business" and sends the owner to onboarding.
      const { data: me } = await api.get('/auth/me');
      setBusiness(me.data.business);
      setUser(me.data.user);
      return { ...data.data, business: me.data.business };
    }
    throw new Error(data.error);
  };

  const register = async (name, email, password) => {
    const { data } = await api.post('/auth/register', { name, email, password });
    if (data.success) {
      localStorage.setItem('bizai_token', data.data.token);
      setUser(data.data.user);
      return data.data;
    }
    throw new Error(data.error);
  };

  const logout = () => {
    if (previewMode) { endPreview(); return; } // keeps a real session, if there is one
    localStorage.removeItem('bizai_token');
    setUser(null);
    setBusiness(null);
    window.location.href = '/login';
  };

  const refreshBusiness = async () => {
    try {
      const { data } = await api.get('/business');
      if (data.success) setBusiness(data.data);
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, business, loading, login, register, logout, refreshBusiness, setUser, setBusiness }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
