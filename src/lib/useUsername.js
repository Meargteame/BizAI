import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import api from './api';

/** Changing the last part of the chat page's address. `save` resolves to whether it worked. */
export default function useUsername() {
  const { business, refreshBusiness } = useAuth();
  const current = business?.slug || '';
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const change = (text) => { setValue(text.toLowerCase().replace(/[\s_]+/g, '-').replace(/^@/, '')); setError(''); };
  const reset = () => { setValue(current); setError(''); };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.put('/business/username', { username: value });
      setValue(data.data.slug);
      await refreshBusiness();
      return true;
    } catch (err) {
      setError(err.response?.data?.error || 'The username could not be saved. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { current, value, change, reset, save, busy, error };
}
