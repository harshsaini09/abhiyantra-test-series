import { createContext, useCallback, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { UserProfile, TestResults, TargetExamTrack } from '../types';
import { clearDashboardHomeCache, fetchCurrentUser, loginWithGoogleApi, logoutUserApi, saveReportCardApi, updateTargetExamApi } from '../utils/api';

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  targetExam: TargetExamTrack;
  gateSubject: string | null;
  setTargetExam: (exam: TargetExamTrack, gateSubject?: string | null) => Promise<void>;
  login: (credential: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserProfile | null>;
  pendingResults: TestResults | null;
  stagePendingResults: (results: TestResults) => void;
  clearPendingResults: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const PENDING_RESULTS_KEY = 'abhiyantra_pending_test_results';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const raw = localStorage.getItem('abhiyantra_user_profile');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [pendingResults, setPendingResults] = useState<TestResults | null>(() => {
    try {
      const saved = sessionStorage.getItem(PENDING_RESULTS_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [targetExam, setTargetExamState] = useState<TargetExamTrack>(() => {
    try {
      const saved = localStorage.getItem('abhiyantra_active_exam');
      if (saved === 'JEE_MAINS' || saved === 'GATE' || saved === 'OTHER' || saved === 'SKILLS') return saved;
    } catch {}
    return 'GATE';
  });

  const [gateSubjectState, setGateSubjectState] = useState<string | null>(() => {
    try {
      return localStorage.getItem('abhiyantra_active_gate_subject');
    } catch {}
    return null;
  });

  // Keep targetExam & gateSubject in sync with user profile
  useEffect(() => {
    if (user?.targetExam) {
      setTargetExamState(user.targetExam);
      try {
        localStorage.setItem('abhiyantra_active_exam', user.targetExam);
      } catch {}
    } else if (user) {
      setTargetExamState('GATE');
      try {
        localStorage.removeItem('abhiyantra_active_exam');
      } catch {}
    }
    if (user?.gateSubject) {
      setGateSubjectState(user.gateSubject);
      try {
        localStorage.setItem('abhiyantra_active_gate_subject', user.gateSubject);
      } catch {}
    } else if (user) {
      setGateSubjectState(null);
      try {
        localStorage.removeItem('abhiyantra_active_gate_subject');
      } catch {}
    }
  }, [user?.id, user?.targetExam, user?.gateSubject]);

  const setTargetExam = async (exam: TargetExamTrack, gateSubject?: string | null) => {
    // Prevent switching once a student has already selected an exam track
    if (user && user.role === 'STUDENT' && user.targetExam && user.targetExam !== exam) {
      console.warn(`Target exam is locked to ${user.targetExam} for student accounts.`);
      return;
    }
    setTargetExamState(exam);
    if (exam === 'GATE' && gateSubject) {
      const cleanSubject = gateSubject.toUpperCase();
      setGateSubjectState(cleanSubject);
      try {
        localStorage.setItem('abhiyantra_active_gate_subject', cleanSubject);
      } catch {}
    } else if (exam !== 'GATE') {
      setGateSubjectState(null);
      try {
        localStorage.removeItem('abhiyantra_active_gate_subject');
      } catch {}
    }
    try {
      localStorage.setItem('abhiyantra_active_exam', exam);
    } catch {}
    if (user) {
      await updateTargetExamApi(exam, gateSubject);
      setUser((prev) =>
        prev
          ? {
              ...prev,
              targetExam: exam,
              gateSubject: exam === 'GATE' ? (gateSubject ? gateSubject.toUpperCase() : prev.gateSubject) : null,
            }
          : null
      );
    }
  };

  // Load user session on mount
  useEffect(() => {
    let mounted = true;
    fetchCurrentUser()
      .then((u) => {
        if (mounted) {
          setUser(u);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Whenever user becomes authenticated, if there is a pending report card from a guest attempt, auto-save it!
  useEffect(() => {
    if (user && pendingResults) {
      saveReportCardApi(pendingResults)
        .then(() => {
          sessionStorage.removeItem(PENDING_RESULTS_KEY);
          setPendingResults(null);
        })
        .catch((err) => {
          console.error('Failed to auto-save pending report card:', err);
        });
    }
  }, [user, pendingResults]);

  const stagePendingResults = useCallback((results: TestResults) => {
    setPendingResults(results);
    try {
      sessionStorage.setItem(PENDING_RESULTS_KEY, JSON.stringify(results));
    } catch {
      // ignore
    }
  }, []);

  const clearPendingResults = useCallback(() => {
    setPendingResults(null);
    try {
      sessionStorage.removeItem(PENDING_RESULTS_KEY);
    } catch {
      // ignore
    }
  }, []);

  const login = async (credential: string): Promise<boolean> => {
    const loggedInUser = await loginWithGoogleApi(credential);
    if (loggedInUser) {
      // Auto-save pending test first (before setUser triggers effect) to prevent duplicate saves
      if (pendingResults) {
        const snapshot = pendingResults;
        clearPendingResults();
        try {
          await saveReportCardApi(snapshot);
        } catch (e) {
          console.error('Auto-save error during login:', e);
        }
      }
      setUser(loggedInUser);
      return true;
    }
    return false;
  };

  const refreshUser = async (): Promise<UserProfile | null> => {
    try {
      const u = await fetchCurrentUser();
      setUser(u);
      return u;
    } catch {
      return user;
    }
  };

  const logout = async () => {
    await logoutUserApi();
    clearDashboardHomeCache();
    clearPendingResults();
    setUser(null);
    setTargetExamState('GATE');
    setGateSubjectState(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        targetExam,
        gateSubject: user?.gateSubject || gateSubjectState,
        setTargetExam,
        login,
        logout,
        refreshUser,
        pendingResults,
        stagePendingResults,
        clearPendingResults,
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
