import { fetchService } from '../config/serviceRequest';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { API_BASE_URL, API_REQUEST_DRIVEN } from '../config/api';

const AuthContext = createContext(null);
const authRequest = { timeoutMs: API_REQUEST_DRIVEN ? 12_000 : 45_000 };

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('user');
    try { return savedUser ? JSON.parse(savedUser) : null; } catch { return null; }
  });

  const login = async (email, password) => {
    const res = await fetchService(API_BASE_URL, `/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }, authRequest);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Login failed');
    }
    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
  };

  const register = async (email, password, displayName) => {
    const res = await fetchService(API_BASE_URL, `/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, displayName }),
    }, authRequest);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Registration failed');
    }
    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
  };

  const replaceToken = useCallback(next => {
    if (typeof next !== 'string' || !next) throw new Error('No replacement session was returned.');
    localStorage.setItem('token', next);
    setToken(next);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  }, []);

  useEffect(() => {
    if (!token) return;
    let expiry = null;
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (Number.isFinite(payload.exp)) expiry = payload.exp * 1000;
    } catch { /* The server rejects invalid tokens. */ }
    let timer;
    function checkExpiry() {
      clearTimeout(timer);
      if (expiry === null) return;
      const remaining = expiry - Date.now();
      if (remaining <= 0) {
        if (localStorage.getItem('token') === token) logout();
      } else timer = setTimeout(checkExpiry, Math.min(remaining, 2147483647));
    }
    function expired(event) {
      if (event.detail === token && localStorage.getItem('token') === token) logout();
    }
    checkExpiry();
    window.addEventListener('focus', checkExpiry);
    window.addEventListener('chesstrace-session-expired', expired);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', checkExpiry);
      window.removeEventListener('chesstrace-session-expired', expired);
    };
  }, [token, logout]);

  const updateUser = (updates) => {
    setUser(prev => {
      const newUser = { ...prev, ...updates };
      localStorage.setItem('user', JSON.stringify(newUser));
      return newUser;
    });
  };

  return (
    <AuthContext.Provider value={{ token, user, login, register, logout, updateUser, replaceToken }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
