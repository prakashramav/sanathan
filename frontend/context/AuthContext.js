'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { api, extractApiError, subscribeUnauthorized } from '@/services/api';
import { deriveAuthFlags, isSessionInvalidationEvent } from '@/utils/authHelpers';
import { clearInMemoryReaderCaches, purgeSanatanaLocalStorage } from '@/utils/readerMemoryCache';
import { clearInMemoryReadStates } from '@/utils/readingProgress';

const AuthContext = createContext(null);

function clearLegacyBrowserAuthStorage({ clearMemory = false } = {}) {
  purgeSanatanaLocalStorage();
  if (clearMemory) {
    clearInMemoryReaderCaches();
    clearInMemoryReadStates();
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const userRef = useRef(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      if (res.success && res.data?.user) {
        setUser(res.data.user);
        setSessionExpired(false);
        return res.data.user;
      }

      const wasSignedIn = Boolean(userRef.current);
      setUser(null);
      clearLegacyBrowserAuthStorage();
      if (isSessionInvalidationEvent({ status: res.status, code: res.error?.code }, wasSignedIn)) {
        setSessionExpired(true);
      }
      return null;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    clearLegacyBrowserAuthStorage();

    const unsubscribe = subscribeUnauthorized((event) => {
      const wasSignedIn = Boolean(userRef.current);
      setUser(null);
      clearLegacyBrowserAuthStorage({ clearMemory: true });
      if (isSessionInvalidationEvent(event, wasSignedIn)) {
        setSessionExpired(true);
      }
    });

    let active = true;
    async function initAuth() {
      await refreshUser();
      if (active) {
        setLoading(false);
      }
    }
    initAuth();

    return () => {
      active = false;
      unsubscribe();
    };
  }, [refreshUser]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    if (res.success && res.data?.user) {
      setUser(res.data.user);
      setSessionExpired(false);
      clearLegacyBrowserAuthStorage();
      return { success: true };
    }
    return { success: false, message: extractApiError(res, 'Login failed') };
  };

  const register = async (name, email, password, preferredLanguage, scriptPreference) => {
    const res = await api.post('/auth/register', {
      name,
      email,
      password,
      preferredLanguage,
      scriptPreference,
    });
    if (res.success && res.data?.user) {
      setUser(res.data.user);
      setSessionExpired(false);
      clearLegacyBrowserAuthStorage();
      return { success: true };
    }
    return { success: false, message: extractApiError(res, 'Registration failed') };
  };

  const updateProfile = async (payload) => {
    const res = await api.put('/auth/profile', payload);
    if (res.success && res.data?.user) {
      setUser(res.data.user);
      return { success: true, user: res.data.user, message: res.message || 'Profile updated.' };
    }
    return { success: false, message: extractApiError(res, 'Could not update profile preferences.') };
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Clear local session state even if network request fails
    }
    setUser(null);
    setSessionExpired(false);
    clearLegacyBrowserAuthStorage({ clearMemory: true });
  };

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const updateAiQuota = useCallback((quota) => {
    if (!quota || typeof quota !== 'object') return;
    setUser((prev) => {
      if (!prev) return prev;
      const prevEnt = prev.entitlement || {};
      const nextIsPro = quota.isPro !== undefined ? Boolean(quota.isPro) : prevEnt.isPro;
      const nextLimit = quota.limit !== undefined ? quota.limit : prevEnt.dailyAiLimit;
      const nextUsed = quota.used !== undefined ? quota.used : prevEnt.dailyAiUsed;
      const nextRemaining = quota.remaining !== undefined ? quota.remaining : prevEnt.dailyAiRemaining;
      const nextDateKey = quota.quotaDateKey || prevEnt.quotaDateKey;
      if (
        prevEnt.isPro === nextIsPro &&
        prevEnt.dailyAiLimit === nextLimit &&
        prevEnt.dailyAiUsed === nextUsed &&
        prevEnt.dailyAiRemaining === nextRemaining &&
        prevEnt.quotaDateKey === nextDateKey
      ) {
        return prev;
      }
      return {
        ...prev,
        entitlement: {
          ...prevEnt,
          isPro: nextIsPro,
          dailyAiLimit: nextLimit,
          dailyAiUsed: nextUsed,
          dailyAiRemaining: nextRemaining,
          quotaDateKey: nextDateKey,
        },
      };
    });
  }, []);

  const { isPremium, isAdmin, isReviewer } = deriveAuthFlags(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sessionExpired,
        clearSessionExpired,
        refreshUser,
        updateAiQuota,
        entitlement: user?.entitlement || null,
        login,
        register,
        updateProfile,
        logout,
        isPremium,
        isAdmin,
        isReviewer,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
