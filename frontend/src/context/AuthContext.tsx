import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  api,
  setAccessToken,
  clearAccessToken,
  silentRefreshAccessToken,
  isAccessTokenExpiringSoon,
  getAccessToken,
} from '../lib/api';

export interface User {
  userId: number;
  email: string;
  displayName: string;
  role: 'STUDENT' | 'CONTENT_EDITOR' | 'ADMIN';
  avatarUrl?: string | null;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  hasCompletedOnboarding: boolean | null;
  login: (token: string, user: User) => void;
  logout: () => Promise<void>;
  updateUser: (partial: Partial<User>) => void;
  refreshSession: () => Promise<boolean>;
  markOnboardingCompleted: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SESSION_HINT_KEY = 'hanzi4u_has_session';

function isGuestLandingOrLoginHash(): boolean {
  if (typeof window === 'undefined') return false;
  const base = (window.location.hash || '#/').split('?')[0];
  return base === '' || base === '#/' || base === '#/landing' || base === '#/login';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    try {
      // Khách mở Landing/Login khi chưa từng đăng nhập sẽ hiển thị ngay lập tức (0ms), không bị chặn chờ 401
      if (isGuestLandingOrLoginHash() && localStorage.getItem(SESSION_HINT_KEY) !== '1') {
        return false;
      }
    } catch {
      // ignore storage errors
    }
    return true;
  });
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean | null>(null);

  const applyRoadmapResult = useCallback((userId: number, roadmapRes: any) => {
    const localKey = `hanzi4u_onboarded_${userId}`;
    if (roadmapRes && (roadmapRes.roadmap || roadmapRes.roadmapId || roadmapRes.courseId || roadmapRes.course_id)) {
      try { localStorage.setItem(localKey, '1'); } catch { /* ignore */ }
      setHasCompletedOnboarding(true);
    } else if (localStorage.getItem(localKey) === '1') {
      setHasCompletedOnboarding(true);
    } else {
      setHasCompletedOnboarding(false);
    }
  }, []);

  const checkOnboardingStatus = useCallback(async (userId: number) => {
    const localKey = `hanzi4u_onboarded_${userId}`;
    if (localStorage.getItem(localKey) === '1') {
      setHasCompletedOnboarding(true);
    }
    try {
      const roadmapRes = await api.get<any>('/users/roadmap?optional=1').catch(() => null);
      applyRoadmapResult(userId, roadmapRes);
    } catch {
      setHasCompletedOnboarding(localStorage.getItem(localKey) === '1');
    }
  }, [applyRoadmapResult]);

  const login = (token: string, userData: User) => {
    try { localStorage.setItem(SESSION_HINT_KEY, '1'); } catch { /* ignore */ }
    setAccessToken(token);
    setUser(userData);
    const localKey = `hanzi4u_onboarded_${userData.userId}`;
    setHasCompletedOnboarding(localStorage.getItem(localKey) === '1' ? true : null);
    void checkOnboardingStatus(userData.userId);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (err) {
      console.warn('Logout API failed:', err);
    } finally {
      try { localStorage.removeItem(SESSION_HINT_KEY); } catch { /* ignore */ }
      clearAccessToken(true);
      setUser(null);
      setHasCompletedOnboarding(null);
      window.location.hash = '#/login';
    }
  };

  const updateUser = (partial: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : null));
  };

  const markOnboardingCompleted = useCallback(() => {
    if (user) {
      localStorage.setItem(`hanzi4u_onboarded_${user.userId}`, '1');
    }
    setHasCompletedOnboarding(true);
  }, [user]);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const token = await silentRefreshAccessToken({ notifyOnFail: false });
      if (token) {
        // Chạy song song /users/me và /users/roadmap thay vì nối tiếp waterfall
        const [profile, roadmapRes] = await Promise.all([
          api.get<any>('/users/me'),
          api.get<any>('/users/roadmap?optional=1').catch(() => null),
        ]);
        const userObj: User = {
          userId: profile.userId,
          email: profile.email,
          displayName: profile.displayName,
          role: profile.role,
          avatarUrl: profile.avatarUrl,
        };
        try { localStorage.setItem(SESSION_HINT_KEY, '1'); } catch { /* ignore */ }
        setUser(userObj);
        applyRoadmapResult(userObj.userId, roadmapRes);
        return true;
      }
      try { localStorage.removeItem(SESSION_HINT_KEY); } catch { /* ignore */ }
      return false;
    } catch {
      try { localStorage.removeItem(SESSION_HINT_KEY); } catch { /* ignore */ }
      clearAccessToken(false);
      setUser(null);
      setHasCompletedOnboarding(null);
      return false;
    }
  }, [applyRoadmapResult]);

  useEffect(() => {
    refreshSession().finally(() => setIsLoading(false));

    const handleUnauthorized = () => {
      setUser(null);
      setHasCompletedOnboarding(null);
    };

    // Wake-up / tab-focus silent refresh: catches laptop sleep or browser timer throttling
    // so users returning mid-lesson or mid-exam stay seamlessly authenticated.
    const handleResumeCheck = () => {
      if (document.visibilityState === 'visible' && getAccessToken() && isAccessTokenExpiringSoon(5 * 60 * 1000)) {
        void silentRefreshAccessToken({ notifyOnFail: true });
      }
    };

    const handleOnline = () => {
      if (getAccessToken() && isAccessTokenExpiringSoon(5 * 60 * 1000)) {
        void silentRefreshAccessToken({ notifyOnFail: true });
      }
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    document.addEventListener('visibilitychange', handleResumeCheck);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
      document.removeEventListener('visibilitychange', handleResumeCheck);
      window.removeEventListener('online', handleOnline);
    };
  }, [refreshSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        hasCompletedOnboarding,
        login,
        logout,
        updateUser,
        refreshSession,
        markOnboardingCompleted,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
