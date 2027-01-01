import { createContext, useCallback, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { UserProfile, TestResults, TargetExamTrack, AcademicClassCode } from '../types';
import {
  clearDashboardHomeCache,
  clearUserScopedCaches,
  fetchCurrentUser,
  getStoredStudentPreview,
  invalidateOfficialTestSeriesCache,
  loginWithGoogleApi,
  logoutUserApi,
  saveReportCardApi,
  saveStudentOnboardingApi,
  setStoredStudentPreview,
  updateStudySettingsApi,
  updateUserProfileApi,
} from '../utils/api';
import type { StudentPreviewConfig } from '../utils/api';

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  targetExam: TargetExamTrack;
  gateSubject: string | null;
  academicClass: AcademicClassCode | null;
  setTargetExam: (exam: TargetExamTrack, gateSubject?: string | null) => Promise<void>;
  saveOnboarding: (payload: {
    targetExam?: TargetExamTrack | null;
    gateSubject?: string | null;
    academicClass?: AcademicClassCode | null;
    includeSkills?: boolean;
  }) => Promise<void>;
  updateProfile: (payload: { name?: string; avatarUrl?: string | null }) => Promise<UserProfile>;
  updateStudySettings: (payload: {
    competitiveTrack?: 'NONE' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM';
    gateSubject?: string | null;
    academicClass?: AcademicClassCode | 'NONE' | null;
  }) => Promise<UserProfile>;
  login: (credential: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserProfile | null>;
  pendingResults: TestResults | null;
  stagePendingResults: (results: TestResults) => void;
  clearPendingResults: () => void;
  isRealAdmin: boolean;
  isStudentPreview: boolean;
  studentPreview: StudentPreviewConfig;
  toggleStudentPreview: (enabled?: boolean) => void;
  updateStudentPreview: (patch: Partial<StudentPreviewConfig>) => void;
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
  const [loading, setLoading] = useState(() => {
    try {
      const hasCachedProfile = Boolean(localStorage.getItem('abhiyantra_user_profile'));
      const hasToken = Boolean(localStorage.getItem('abhiyantra_auth_token'));
      return !(hasCachedProfile && hasToken);
    } catch {
      return true;
    }
  });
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
      if (saved === 'JEE_MAINS' || saved === 'GATE' || saved === 'IIT_JAM' || saved === 'OTHER' || saved === 'SKILLS') return saved;
    } catch {}
    return 'GATE';
  });

  const [gateSubjectState, setGateSubjectState] = useState<string | null>(() => {
    try {
      return localStorage.getItem('abhiyantra_active_gate_subject');
    } catch {}
    return null;
  });

  const [studentPreview, setStudentPreview] = useState<StudentPreviewConfig>(() => getStoredStudentPreview());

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
    if (isStudentPreview) {
      throw new Error('Exit Student View before modifying account settings.');
    }
    const isStaff = user?.role === 'ADMIN' || user?.role === 'TEACHER';
    const isCompetitiveSwitch =
      user &&
      !isStaff &&
      user.hasCompletedTrackOnboarding &&
      (user.targetExam === 'GATE' || user.targetExam === 'JEE_MAINS' || user.targetExam === 'IIT_JAM') &&
      user.targetExam !== exam;
    if (isCompetitiveSwitch) {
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
      const saved = await saveStudentOnboardingApi({ targetExam: exam, gateSubject });
      setUser((prev) =>
        prev
          ? {
              ...prev,
              targetExam: (saved.targetExam !== undefined ? (saved.targetExam as TargetExamTrack) : prev.targetExam) || exam,
              gateSubject: saved.gateSubject !== undefined ? saved.gateSubject : null,
              academicClass: saved.academicClass !== undefined ? saved.academicClass : (prev.academicClass ?? null),
              hasCompletedTrackOnboarding: Boolean(saved.hasCompletedTrackOnboarding ?? true),
            }
          : null
      );
    }
  };

  const saveOnboarding = async (payload: {
    targetExam?: TargetExamTrack | null;
    gateSubject?: string | null;
    academicClass?: AcademicClassCode | null;
    includeSkills?: boolean;
  }) => {
    if (isStudentPreview) {
      throw new Error('Exit Student View before modifying onboarding settings.');
    }
    const saved = await saveStudentOnboardingApi(payload);
    if (saved.targetExam) {
      setTargetExamState(saved.targetExam as TargetExamTrack);
      try {
        localStorage.setItem('abhiyantra_active_exam', saved.targetExam);
      } catch {}
    }
    if (saved.gateSubject) {
      setGateSubjectState(saved.gateSubject);
      try {
        localStorage.setItem('abhiyantra_active_gate_subject', saved.gateSubject);
      } catch {}
    }
    setUser((prev) =>
      prev
        ? {
            ...prev,
            targetExam: saved.targetExam !== undefined ? (saved.targetExam as TargetExamTrack | null) : (prev.targetExam ?? null),
            gateSubject: saved.gateSubject !== undefined ? saved.gateSubject : (prev.gateSubject ?? null),
            academicClass: saved.academicClass !== undefined ? saved.academicClass : (prev.academicClass ?? null),
            hasCompletedTrackOnboarding: Boolean(saved.hasCompletedTrackOnboarding ?? true),
          }
        : null
    );
  };

  // Load user session on mount
  useEffect(() => {
    let mounted = true;
    fetchCurrentUser()
      .then((u) => {
        if (mounted) {
          if (u && u.role === 'STUDENT' && !u.hasCompletedTrackOnboarding) {
            clearDashboardHomeCache();
            invalidateOfficialTestSeriesCache();
          }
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
          try {
            sessionStorage.removeItem(PENDING_RESULTS_KEY);
          } catch {}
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
        try {
          await saveReportCardApi(snapshot);
          clearPendingResults();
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
    setStoredStudentPreview(null);
    setStudentPreview({ ...getStoredStudentPreview(), enabled: false });
    invalidateOfficialTestSeriesCache();
    clearDashboardHomeCache();
    clearPendingResults();
    setUser(null);
    setTargetExamState('GATE');
    setGateSubjectState(null);
  };

  const isRealAdmin = Boolean(
    user &&
      (user.role === 'ADMIN' ||
        ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes((user.email || '').toLowerCase().trim()))
  );
  const isStudentPreview = isRealAdmin && studentPreview.enabled;

  const effectiveUser: UserProfile | null =
    !user
      ? null
      : !isStudentPreview
      ? user
      : {
          ...user,
          role: 'STUDENT',
          email: 'student-preview@abhiyantra.in',
          targetExam: studentPreview.exam,
          gateSubject: studentPreview.exam === 'GATE' ? studentPreview.gatePaper : null,
          academicClass:
            studentPreview.exam === 'OTHER'
              ? studentPreview.academicClass
              : studentPreview.exam === 'JEE_MAINS' && studentPreview.includeBoardClass
              ? studentPreview.includeBoardClass
              : null,
          hasCompletedTrackOnboarding: true,
          isSubscribed: studentPreview.simulatePro,
          subscriptionTier: !studentPreview.simulatePro
            ? null
            : studentPreview.exam === 'IIT_JAM'
            ? 'jam-lectures-combo-pass'
            : studentPreview.exam === 'JEE_MAINS'
            ? 'jee-complete-pass'
            : studentPreview.exam === 'OTHER'
            ? studentPreview.academicClass === 'CLASS_10'
              ? 'class-10-pass'
              : 'class-12-pcm-pass'
            : studentPreview.exam === 'SKILLS'
            ? 'skill-pro'
            : 'gate-complete-pass',
          rankPushAccess: studentPreview.exam === 'GATE' && studentPreview.simulateRankPush,
          rankPushUntil: null,
        };

  const toggleStudentPreview = useCallback(
    (enabled?: boolean) => {
      if (!isRealAdmin) return;
      const nextEnabled = enabled !== undefined ? enabled : !studentPreview.enabled;
      const isAcademicsContext =
        typeof window !== 'undefined' &&
        (window.location.pathname.startsWith('/academics') ||
          window.location.pathname.startsWith('/school-college'));
      const seededExam: StudentPreviewConfig['exam'] = isAcademicsContext
        ? 'OTHER'
        : targetExam === 'JEE_MAINS' || targetExam === 'IIT_JAM' || targetExam === 'OTHER' || targetExam === 'SKILLS'
        ? targetExam
        : 'GATE';
      const next: StudentPreviewConfig = nextEnabled
        ? {
            ...studentPreview,
            enabled: true,
            exam: seededExam,
            gatePaper: gateSubjectState === 'AE' || gateSubjectState === 'CE' ? gateSubjectState : 'DA',
            academicClass: isAcademicsContext ? 'CLASS_12' : studentPreview.academicClass,
            includeBoardClass: null,
          }
        : { ...studentPreview, enabled: false };
      setStoredStudentPreview(nextEnabled ? next : null);
      setStudentPreview(next);
      clearUserScopedCaches();
      const adminOnlyPaths = ['/admin/payments', '/question-bank', '/qbank'];
      if (nextEnabled && adminOnlyPaths.some((p) => window.location.pathname.startsWith(p))) {
        window.location.href = '/';
        return;
      }
      window.location.reload();
    },
    [isRealAdmin, studentPreview, targetExam, gateSubjectState]
  );

  const updateStudentPreview = useCallback(
    (patch: Partial<StudentPreviewConfig>) => {
      if (!isRealAdmin) return;
      const next: StudentPreviewConfig = { ...studentPreview, ...patch, enabled: true };
      setStoredStudentPreview(next);
      setStudentPreview(next);
      clearUserScopedCaches();
      window.location.reload();
    },
    [isRealAdmin, studentPreview]
  );

  const updateProfile = async (payload: { name?: string; avatarUrl?: string | null }): Promise<UserProfile> => {
    if (isStudentPreview) {
      throw new Error('Exit Student View before modifying profile settings.');
    }
    const res = await updateUserProfileApi(payload);
    setUser(res.user);
    return res.user;
  };

  const updateStudySettings = async (payload: {
    competitiveTrack?: 'NONE' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM';
    gateSubject?: string | null;
    academicClass?: AcademicClassCode | 'NONE' | null;
  }): Promise<UserProfile> => {
    if (isStudentPreview) {
      throw new Error('Exit Student View before modifying study settings.');
    }
    const res = await updateStudySettingsApi(payload);
    clearUserScopedCaches();
    setUser(res.user);
    if (res.user.targetExam) {
      setTargetExamState(res.user.targetExam as TargetExamTrack);
    }
    setGateSubjectState(res.user.gateSubject ?? null);
    return res.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user: effectiveUser,
        loading,
        targetExam: isStudentPreview ? studentPreview.exam : targetExam,
        gateSubject: isStudentPreview
          ? studentPreview.exam === 'GATE'
            ? studentPreview.gatePaper
            : null
          : user?.gateSubject || gateSubjectState,
        academicClass: isStudentPreview
          ? (effectiveUser?.academicClass ?? null)
          : user?.academicClass || null,
        setTargetExam,
        saveOnboarding,
        updateProfile,
        updateStudySettings,
        login,
        logout,
        refreshUser,
        pendingResults,
        stagePendingResults,
        clearPendingResults,
        isRealAdmin,
        isStudentPreview,
        studentPreview,
        toggleStudentPreview,
        updateStudentPreview,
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
