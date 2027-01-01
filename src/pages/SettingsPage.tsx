import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  Code2,
  GraduationCap,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import type { AcademicClassCode } from '../types';
import { ACADEMIC_CLASS_OPTIONS, formatAcademicClassLabel } from '../utils/academicClasses';
import { ACTIVE_GATE_PAPERS, formatGatePaperLabel } from '../utils/gatePapers';
import {
  clearUserScopedCaches,
  fetchGamificationSummaryApi,
} from '../utils/api';
import BadgesGrid from '../components/BadgesGrid';
import type { GamificationSummary } from '../types';
import {
  fetchCoursesApi,
  unenrollCourseApi,
  type CourseSummary,
} from '../utils/coursesApi';
import {
  formatPassScopeLabel,
  getPassExamScope,
} from '../utils/passAccess';

async function compressImageToDataUrl(file: File, maxSize = 200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const webp = canvas.toDataURL('image/webp', 0.82);
        const output = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.82);
        if (output.length > 200_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.65));
        } else {
          resolve(output);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const { user, refreshUser, updateProfile, updateStudySettings, logout } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const isStaff = isAdmin || isTeacher;

  // ── Profile Form State ──
  const [displayName, setDisplayName] = useState(user?.name || '');
  const [avatarDraft, setAvatarDraft] = useState<string | null>(user?.avatarUrl ?? null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // ── Study Tracks State ──
  const [selectedClass, setSelectedClass] = useState<AcademicClassCode | 'NONE'>(
    user?.academicClass || 'NONE'
  );
  const [savingClass, setSavingClass] = useState(false);
  const [classNotice, setClassNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const initialCompTrack: 'NONE' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM' =
    user?.targetExam === 'GATE'
      ? 'GATE'
      : user?.targetExam === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : user?.targetExam === 'IIT_JAM'
      ? 'IIT_JAM'
      : 'NONE';
  const [compTrack, setCompTrack] = useState<'NONE' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM'>(initialCompTrack);
  const [gateBranch, setGateBranch] = useState<string>(user?.gateSubject || ACTIVE_GATE_PAPERS[0]?.code || 'DA');
  const [savingComp, setSavingComp] = useState(false);
  const [compNotice, setCompNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // ── Enrolled Skill Courses State ──
  const [enrolledCourses, setEnrolledCourses] = useState<CourseSummary[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [confirmLeaveCourseId, setConfirmLeaveCourseId] = useState<string | null>(null);
  const [leavingCourseId, setLeavingCourseId] = useState<string | null>(null);
  const [courseNotice, setCourseNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // ── Device Cache Notice ──
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [gamification, setGamification] = useState<GamificationSummary | null>(null);

  useEffect(() => {
    setDisplayName(user?.name || '');
    setAvatarDraft(user?.avatarUrl ?? null);
    setSelectedClass(user?.academicClass || 'NONE');
    setCompTrack(
      user?.targetExam === 'GATE'
        ? 'GATE'
        : user?.targetExam === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : user?.targetExam === 'IIT_JAM'
        ? 'IIT_JAM'
        : 'NONE'
    );
    if (user?.gateSubject) setGateBranch(user.gateSubject);
  }, [user]);

  useEffect(() => {
    if (!user || isStaff) return;
    let active = true;
    fetchGamificationSummaryApi().then((g) => {
      if (active && g) setGamification(g);
    }).catch(() => {});
    setLoadingCourses(true);
    fetchCoursesApi('SKILL')
      .then((list) => {
        if (active) {
          setEnrolledCourses((list || []).filter((c) => c.enrolled));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingCourses(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, isStaff]);

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileNotice(null);
    try {
      const compressed = await compressImageToDataUrl(file, 200);
      setAvatarDraft(compressed);
    } catch (err: any) {
      setProfileNotice({ type: 'err', text: err?.message || 'Failed to process photo.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setProfileNotice({ type: 'err', text: 'Name must be at least 2 characters long.' });
      return;
    }
    try {
      setSavingProfile(true);
      await updateProfile({ name: trimmed, avatarUrl: avatarDraft });
      setProfileNotice({ type: 'ok', text: 'Profile name and photo updated.' });
    } catch (err: any) {
      setProfileNotice({ type: 'err', text: err?.message || 'Failed to save profile changes.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSchoolClass = async (nextValue: AcademicClassCode | 'NONE') => {
    setClassNotice(null);
    const prevValue = selectedClass;
    try {
      setSavingClass(true);
      setSelectedClass(nextValue);
      await updateStudySettings({ academicClass: nextValue });
      setClassNotice({
        type: 'ok',
        text:
          nextValue === 'NONE'
            ? 'Removed from School & College track.'
            : `Updated School & College track to ${formatAcademicClassLabel(nextValue)}.`,
      });
    } catch (err: any) {
      setSelectedClass(prevValue);
      setClassNotice({ type: 'err', text: err?.message || 'Could not update School & College class.' });
    } finally {
      setSavingClass(false);
    }
  };

  const handleSaveCompetitive = async () => {
    setCompNotice(null);
    try {
      setSavingComp(true);
      await updateStudySettings({
        competitiveTrack: compTrack,
        gateSubject: compTrack === 'GATE' ? gateBranch : null,
      });
      setCompNotice({
        type: 'ok',
        text:
          compTrack === 'NONE'
            ? 'Competitive Exam track removed. Any active Pro Pass remains safely preserved.'
            : compTrack === 'GATE'
            ? `Competitive track updated to GATE (${formatGatePaperLabel(gateBranch)}).`
            : compTrack === 'IIT_JAM'
            ? 'Competitive track updated to IIT JAM.'
            : 'Competitive track updated to JEE Mains.',
      });
    } catch (err: any) {
      setCompNotice({ type: 'err', text: err?.message || 'Could not update Competitive Exam track.' });
    } finally {
      setSavingComp(false);
    }
  };

  const handleLeaveCourse = async (course: CourseSummary) => {
    setCourseNotice(null);
    try {
      setLeavingCourseId(course.id);
      await unenrollCourseApi(course.id);
      setEnrolledCourses((prev) => prev.filter((c) => c.id !== course.id));
      setConfirmLeaveCourseId(null);
      setCourseNotice({
        type: 'ok',
        text: `Unenrolled from "${course.title}". Saved workspace code stays intact.`,
      });
    } catch (err: any) {
      setCourseNotice({ type: 'err', text: err?.message || 'Failed to unenroll from course.' });
    } finally {
      setLeavingCourseId(null);
    }
  };

  const handleClearCache = async () => {
    clearUserScopedCaches();
    const fresh = await refreshUser();
    try {
      if (fresh?.targetExam) localStorage.setItem('abhiyantra_active_exam', fresh.targetExam);
      if (fresh?.gateSubject) localStorage.setItem('abhiyantra_active_gate_subject', fresh.gateSubject);
    } catch {}
    setCacheNotice('Local cache cleared and synced with server.');
    window.setTimeout(() => setCacheNotice(null), 4000);
  };

  const passScope = getPassExamScope(user);
  const roleLabel = isAdmin ? 'Platform Admin' : isTeacher ? 'Faculty / Teacher' : 'Student';
  const initials = (displayName || user?.name || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="max-w-3xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-8 pb-24 sm:pb-12 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-700 mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Home
            </button>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Profile &amp; Study Settings
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Manage your profile identity{!isStaff ? ', school class, competitive exam, and skill courses' : ' and account controls'}.
            </p>
          </div>
          <span className="shrink-0 px-3 py-1 rounded-full text-xs font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
            {roleLabel}
          </span>
        </div>

        {/* 1. Profile Information (All Roles) */}
        <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Profile Information</h2>
              <p className="text-xs text-slate-500">Update your display name or photo. Email and account role stay locked.</p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            {/* Avatar Picker */}
            <div className="flex flex-wrap items-center gap-4">
              {avatarDraft ? (
                <img
                  src={avatarDraft}
                  alt={displayName || 'Profile'}
                  className="w-20 h-20 rounded-2xl object-cover border-2 border-indigo-100 shadow-xs"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-indigo-600 text-white font-black text-2xl flex items-center justify-center shadow-xs">
                  {initials}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Upload Photo
                  </button>
                  {avatarDraft && (
                    <button
                      type="button"
                      onClick={() => setAvatarDraft(null)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Photo
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Auto-compressed to square JPEG/WebP for fast mobile loading.
                </p>
              </div>
            </div>

            {/* Editable Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Display Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  placeholder="Enter your name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>

              {/* Strictly Read-Only Email */}
              <div>
                <label className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1.5">
                  <span className="flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    Email ID
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                    <Lock className="w-2.5 h-2.5" />
                    Read-only
                  </span>
                </label>
                <input
                  type="email"
                  value={user?.email || ''}
                  readOnly
                  disabled
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-sm font-medium text-slate-500 cursor-not-allowed"
                />
              </div>
            </div>

            {/* Strictly Read-Only Account Type */}
            <div>
              <label className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1.5">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                  Account Type
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                  <Lock className="w-2.5 h-2.5" />
                  Read-only
                </span>
              </label>
              <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-sm font-bold text-slate-600 flex items-center justify-between">
                <span>{roleLabel}</span>
                <span className="text-[11px] font-medium text-slate-400">Managed by platform</span>
              </div>
            </div>

            {profileNotice && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold ${
                  profileNotice.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {profileNotice.text}
              </div>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-60"
            >
              {savingProfile ? 'Saving Profile...' : 'Save Profile Changes'}
            </button>
          </form>
        </section>

        {/* Student-Only Study Track Sections */}
        {!isStaff && (
          <>
            {/* 2. School & College Track */}
            <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900">School &amp; College Class</h2>
                    <p className="text-xs text-slate-500">
                      Switch your class anytime (up or down) or remove yourself from School &amp; College.
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                    user?.academicClass
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {user?.academicClass ? formatAcademicClassLabel(user.academicClass) : 'Not Enrolled'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {ACADEMIC_CLASS_OPTIONS.map((opt) => {
                  const isActive = selectedClass === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setSelectedClass(opt.code)}
                      className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                          : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className={`text-xs sm:text-sm font-extrabold ${isActive ? 'text-emerald-900' : 'text-slate-800'}`}>
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{opt.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              {classNotice && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold ${
                    classNotice.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {classNotice.text}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={savingClass || selectedClass === 'NONE'}
                  onClick={() => handleSaveSchoolClass(selectedClass)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {savingClass ? 'Saving...' : 'Save Selected Class'}
                </button>
                {user?.academicClass && (
                  <button
                    type="button"
                    disabled={savingClass}
                    onClick={() => handleSaveSchoolClass('NONE')}
                    className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    Remove School / College Track
                  </button>
                )}
              </div>
            </section>

            {/* 3. Competitive Exam Track */}
            <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Competitive Exam Track</h2>
                    <p className="text-xs text-slate-500">
                      Switch between GATE, JEE Mains, and IIT JAM, change your GATE branch, or opt out anytime.
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                    user?.targetExam === 'GATE' || user?.targetExam === 'JEE_MAINS' || user?.targetExam === 'IIT_JAM'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {user?.targetExam === 'GATE'
                    ? `GATE · ${user.gateSubject || 'Branch'}`
                    : user?.targetExam === 'JEE_MAINS'
                    ? 'JEE Mains'
                    : user?.targetExam === 'IIT_JAM'
                    ? 'IIT JAM'
                    : 'Not Enrolled'}
                </span>
              </div>

              {user?.isSubscribed && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <p className="font-extrabold flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                    Pro Pass Safety Guarantee ({formatPassScopeLabel(user)})
                  </p>
                  <p className="text-amber-800 leading-relaxed">
                    Switching or removing your Competitive Exam <strong>never deletes or expires</strong> your active Pro Pass.{' '}
                    {passScope === null
                      ? 'Your All-Access Complete Pro Pass unlocks every competitive and board exam automatically.'
                      : passScope === 'OTHER'
                      ? 'Your School & Board pass continues unlocking your enrolled board class tests.'
                      : `However, single-exam passes are exam-specific: a ${
                          passScope === 'JEE_MAINS' ? 'JEE Mains' : passScope === 'IIT_JAM' ? 'IIT JAM' : 'GATE'
                        } pass unlocks ${
                          passScope === 'JEE_MAINS' ? 'JEE Mains' : passScope === 'IIT_JAM' ? 'IIT JAM' : 'GATE'
                        } paid tests.`}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  { id: 'GATE' as const, title: 'GATE Exam', desc: 'Branch mocks + Eng. Maths' },
                  { id: 'JEE_MAINS' as const, title: 'JEE Mains', desc: 'NTA pattern PCM mocks' },
                  { id: 'IIT_JAM' as const, title: 'IIT JAM', desc: 'M.Sc. entrance mocks' },
                  { id: 'NONE' as const, title: 'None / Opt Out', desc: 'Hide competitive exam' },
                ].map((opt) => {
                  const isActive = compTrack === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCompTrack(opt.id)}
                      className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                        isActive
                          ? opt.id === 'NONE'
                            ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-400/20'
                            : 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/20'
                          : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs sm:text-sm font-extrabold text-slate-900">{opt.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {compTrack === 'GATE' && (
                <div className="pt-1 space-y-2">
                  <label className="block text-xs font-bold text-slate-700">GATE Paper Branch</label>
                  <div className="flex flex-wrap gap-2">
                    {ACTIVE_GATE_PAPERS.map((paper) => {
                      const active = gateBranch === paper.code;
                      return (
                        <button
                          key={paper.code}
                          type="button"
                          onClick={() => setGateBranch(paper.code)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                          }`}
                        >
                          {paper.emoji} {paper.shortName} ({paper.code})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {compNotice && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold ${
                    compNotice.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {compNotice.text}
                </div>
              )}

              <button
                type="button"
                disabled={savingComp}
                onClick={handleSaveCompetitive}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-50"
              >
                {savingComp ? 'Updating Track...' : 'Save Competitive Exam Settings'}
              </button>
            </section>

            {/* 4. Enrolled Skill Courses */}
            <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                    <Code2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Enrolled Skill Courses</h2>
                    <p className="text-xs text-slate-500">
                      Leave a course cleanly to remove it from your dashboard. Your saved Python IDE code stays preserved.
                    </p>
                  </div>
                </div>
                <Link
                  to="/skills"
                  className="shrink-0 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                >
                  Browse Skills &rarr;
                </Link>
              </div>

              {loadingCourses ? (
                <div className="space-y-2">
                  <div className="h-14 rounded-2xl bg-slate-100 animate-pulse" />
                  <div className="h-14 rounded-2xl bg-slate-100 animate-pulse" />
                </div>
              ) : enrolledCourses.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-center justify-between gap-3">
                  <span>You are not enrolled in any Skill Courses right now.</span>
                  <Link
                    to="/skills"
                    className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-bold shrink-0"
                  >
                    Explore Courses
                  </Link>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {enrolledCourses.map((course) => (
                    <div
                      key={course.id}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/skills/course/${course.slug}`}
                          className="text-sm font-extrabold text-slate-900 hover:text-indigo-600 truncate block"
                        >
                          {course.title}
                        </Link>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {course.category} &bull; {course.completedLessons}/{course.lessonCount} lessons completed
                        </p>
                      </div>

                      {confirmLeaveCourseId === course.id ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={leavingCourseId === course.id}
                            onClick={() => handleLeaveCourse(course)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {leavingCourseId === course.id ? 'Removing...' : 'Confirm Leave'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmLeaveCourseId(null)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmLeaveCourseId(course.id)}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold shrink-0 cursor-pointer transition"
                        >
                          Leave Course
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {courseNotice && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold ${
                    courseNotice.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {courseNotice.text}
                </div>
              )}
            </section>

            {/* 4.5 Achievements & Badges Showcase */}
            {gamification && (
              <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                      <Award className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        Achievements &amp; Badges ({gamification.badges.filter((b) => b.earned).length}/{gamification.badges.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Level {gamification.levelInfo.level} ({gamification.levelInfo.title}) &bull;{' '}
                        {gamification.totalXp.toLocaleString('en-IN')} XP &bull; {gamification.currentStreak}-day streak
                      </p>
                    </div>
                  </div>
                </div>
                <BadgesGrid badges={gamification.badges} />
              </section>
            )}
          </>
        )}

        {/* 5. Pro Pass & Device Controls (All Roles) */}
        <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Pro Pass &amp; Account Controls</h2>
              <p className="text-xs text-slate-500">View active subscription details, refresh cached data, or sign out.</p>
            </div>
          </div>

          {!isStaff && (
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {user?.isSubscribed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                  )}
                  <p className="text-sm font-extrabold text-slate-900">
                    {formatPassScopeLabel(user)}
                  </p>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {user?.isSubscribed && user.subscriptionUntil
                    ? `Valid until ${new Date(user.subscriptionUntil).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}`
                    : user?.isSubscribed
                    ? 'Active competitive Pro Pass on your account.'
                    : 'Free tier active. School/College Board tests remain free for everyone.'}
                </p>
              </div>
              <Link
                to="/pricing"
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold text-center shrink-0"
              >
                {user?.isSubscribed ? 'View Pass Plans' : 'Upgrade Pro Pass'}
              </Link>
            </div>
          )}

          {cacheNotice && (
            <div className="p-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
              {cacheNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleClearCache}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Clear Local Cache &amp; Sync
            </button>

            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
