import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  Megaphone,
  Pencil,
  Pin,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { DoneHangTag } from '../components/DoneHangTag';
import { ActionButtonLoadingContent } from '../components/ActionWaveLoader';
import { AnnouncementListSkeleton } from '../components/MobileSkeletons';
import QuickStartSheet from '../components/QuickStartSheet';
import { AuthGateModal } from '../components/AuthGate';
import { useAuth } from '../context/AuthContext';
import { fetchOfficialTestByIdApi, fetchOfficialTestSeriesApi } from '../utils/api';
import { ACADEMIC_CLASS_OPTIONS, formatAcademicClassLabel } from '../utils/academicClasses';
import { ACTIVE_GATE_PAPERS } from '../utils/gatePapers';
import { hasExamPassAccess } from '../utils/passAccess';
import { classifyAnnouncementDay, sortAnnouncementsByIstSchedule } from '../utils/announcementSchedule';
import {
  createAnnouncementApi,
  deleteAnnouncementApi,
  fetchAnnouncementsApi,
  getCachedAnnouncements,
  updateAnnouncementApi,
  type AcademicAnnouncementItem,
  type AnnouncementCategory,
  type AnnouncementTrack,
} from '../utils/announcementsApi';

const CATEGORY_META: Record<
  string,
  { label: string; badgeClass: string; dateBgClass: string }
> = {
  PROCTORED_TEST: {
    label: 'Proctored Test',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    dateBgClass: 'bg-rose-600 text-white',
  },
  MOCK_TEST: {
    label: 'Mock Test',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    dateBgClass: 'bg-amber-600 text-white',
  },
  PLAN: {
    label: 'Academic Plan',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dateBgClass: 'bg-emerald-600 text-white',
  },
  NOTICE: {
    label: 'Notice',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    dateBgClass: 'bg-indigo-600 text-white',
  },
};

const TARGET_CLASSES = ['ALL', ...ACADEMIC_CLASS_OPTIONS.map((c) => c.code)];
const TARGET_TRACK_OPTIONS: Array<{ code: AnnouncementTrack; label: string; pillClass: string }> = [
  { code: 'BOARDS', label: 'School & College', pillClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  { code: 'GATE', label: 'GATE', pillClass: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  { code: 'JEE_MAINS', label: 'JEE Mains', pillClass: 'bg-sky-100 text-sky-800 border-sky-200' },
  { code: 'IIT_JAM', label: 'IIT JAM', pillClass: 'bg-violet-100 text-violet-800 border-violet-200' },
  { code: 'SKILLS', label: 'Skill Courses', pillClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { code: 'ALL', label: 'All Platform', pillClass: 'bg-slate-100 text-slate-700 border-slate-200' },
];
const GATE_PAPER_SCOPES = ['ALL', 'ENG_MATH', ...ACTIVE_GATE_PAPERS.map((p) => p.code)];

function resolveAnnouncementTrack(item: AcademicAnnouncementItem): AnnouncementTrack {
  const raw = String(item.targetTrack || '').toUpperCase();
  if (raw === 'GATE' || raw === 'JEE_MAINS' || raw === 'IIT_JAM' || raw === 'SKILLS' || raw === 'ALL' || raw === 'BOARDS') {
    if (raw !== 'BOARDS') return raw;
  }
  if (item.linkedTest?.examCategory === 'GATE') return 'GATE';
  if (item.linkedTest?.examCategory === 'JEE_MAINS') return 'JEE_MAINS';
  if (item.linkedTest?.examCategory === 'IIT_JAM') return 'IIT_JAM';
  return (raw as AnnouncementTrack) || 'BOARDS';
}

function formatTrackBadgeLabel(item: AcademicAnnouncementItem): { label: string; className: string } {
  const track = resolveAnnouncementTrack(item);
  if (track === 'GATE') {
    const gp = (item.gatePaper || item.linkedTest?.gatePaper || 'ALL').toUpperCase();
    const gpLabel = gp === 'ENG_MATH' ? 'Eng. Maths · Common' : gp === 'ALL' ? 'All Branches' : gp;
    return {
      label: `GATE · ${gpLabel}`,
      className: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    };
  }
  if (track === 'JEE_MAINS') {
    return { label: 'JEE Mains', className: 'bg-sky-100 text-sky-800 border-sky-200' };
  }
  if (track === 'IIT_JAM') {
    return { label: 'IIT JAM', className: 'bg-violet-100 text-violet-800 border-violet-200' };
  }
  if (track === 'SKILLS') {
    return { label: 'Skill Courses', className: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
  }
  if (track === 'ALL') {
    return { label: 'All Platform', className: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
  return {
    label: formatAcademicClassLabel(item.targetClass),
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

function formatCalendarBadge(dateStr?: string | null): { day: string; month: string } | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    day: String(parsed.getUTCDate()).padStart(2, '0'),
    month: parsed.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase(),
  };
}

function toIstDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
}

function fromIstDatetimeLocalValue(val: string): string | null {
  if (!val || !val.trim()) return null;
  const d = new Date(`${val.trim()}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatIstUnlockLabel(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export default function AcademicAnnouncementsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [openingAnnouncementId, setOpeningAnnouncementId] = useState<string | null>(null);
  const [quickStartTest, setQuickStartTest] = useState<any | null>(null);
  const [quickStartPortalMode, setQuickStartPortalMode] = useState<'COMPETITIVE' | 'ACADEMICS'>('ACADEMICS');
  const [pendingAnnouncementLaunch, setPendingAnnouncementLaunch] = useState<{
    announcementId: string;
    testId: string;
    examCategory: string;
  } | null>(null);
  const isTeacherOrAdmin =
    user?.role === 'ADMIN' ||
    user?.role === 'TEACHER' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const canCreateAnnouncement = Boolean(isTeacherOrAdmin);

  const [announcements, setAnnouncements] = useState<AcademicAnnouncementItem[]>(
    () => getCachedAnnouncements() || []
  );
  const [loading, setLoading] = useState(() => !(getCachedAnnouncements()?.length));
  const [trackFilter, setTrackFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('PROCTORED_TEST');
  const [targetTrack, setTargetTrack] = useState<AnnouncementTrack>('BOARDS');
  const [targetClass, setTargetClass] = useState('CLASS_12');
  const [gatePaper, setGatePaper] = useState('ALL');
  const [scheduledDate, setScheduledDate] = useState('');
  const [timeSlot, setTimeSlot] = useState('Opens at 2:00 PM IST');
  const [linkedTestId, setLinkedTestId] = useState('');
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [allOfficialTests, setAllOfficialTests] = useState<
    Array<{
      id: string;
      title: string;
      durationMinutes: number;
      examCategory?: string;
      gatePaper?: string | null;
      academicClass?: string | null;
      opensAt?: string | null;
    }>
  >([]);
  const [isPinned, setIsPinned] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasScheduledLock = announcements.some(
    (a) => Boolean(a.linkedTest?.opensAt && new Date(a.linkedTest.opensAt).getTime() > nowMs)
  );
  useEffect(() => {
    if (!hasScheduledLock) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasScheduledLock]);

  const loadAnnouncements = async () => {
    try {
      if (announcements.length === 0) setLoading(true);
      const list = await fetchAnnouncementsApi();
      setAnnouncements(list);
    } catch {
      if (announcements.length === 0) setAnnouncements([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnnouncements();
  }, []);

  useEffect(() => {
    if (!canCreateAnnouncement) return;
    fetchOfficialTestSeriesApi('ALL')
      .then((res) => {
        setAllOfficialTests(
          (res.tests || []).map((t) => ({
            id: t.id,
            title: t.title,
            durationMinutes: t.durationMinutes,
            examCategory: t.examCategory,
            gatePaper: t.gatePaper ?? null,
            academicClass: t.academicClass ? String(t.academicClass) : null,
            opensAt: t.opensAt ?? null,
          }))
        );
      })
      .catch(() => {
        setAllOfficialTests([]);
      });
  }, [canCreateAnnouncement]);

  const linkableTestsForSelectedTrack = useMemo(() => {
    if (targetTrack === 'BOARDS') return allOfficialTests.filter((t) => t.examCategory === 'OTHER');
    if (targetTrack === 'GATE') return allOfficialTests.filter((t) => t.examCategory === 'GATE');
    if (targetTrack === 'JEE_MAINS') return allOfficialTests.filter((t) => t.examCategory === 'JEE_MAINS');
    if (targetTrack === 'IIT_JAM') return allOfficialTests.filter((t) => t.examCategory === 'IIT_JAM');
    return allOfficialTests;
  }, [allOfficialTests, targetTrack]);

  const studentTrackPills = useMemo(() => {
    if (!user || isTeacherOrAdmin) return TARGET_TRACK_OPTIONS;
    const pills: Array<{ code: AnnouncementTrack; label: string; pillClass: string }> = [];
    if (user.targetExam === 'GATE') {
      pills.push({ code: 'GATE', label: user.gateSubject ? `GATE ${user.gateSubject}` : 'GATE', pillClass: 'bg-indigo-100 text-indigo-800 border-indigo-200' });
    } else if (user.targetExam === 'JEE_MAINS') {
      pills.push({ code: 'JEE_MAINS', label: 'JEE Mains', pillClass: 'bg-sky-100 text-sky-800 border-sky-200' });
    } else if (user.targetExam === 'IIT_JAM') {
      pills.push({ code: 'IIT_JAM', label: 'IIT JAM', pillClass: 'bg-violet-100 text-violet-800 border-violet-200' });
    }
    if (user.academicClass || user.targetExam === 'OTHER') {
      pills.push({ code: 'BOARDS', label: formatAcademicClassLabel(user.academicClass), pillClass: 'bg-amber-100 text-amber-800 border-amber-200' });
    }
    const hasSkillAnn = announcements.some((a) => resolveAnnouncementTrack(a) === 'SKILLS');
    if (user.targetExam === 'SKILLS' || hasSkillAnn) {
      pills.push({ code: 'SKILLS', label: 'Skill Courses', pillClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' });
    }
    return pills;
  }, [user, isTeacherOrAdmin, announcements]);

  const filteredAnnouncements = useMemo(() => {
    const filtered = announcements.filter((item) => {
      const itemTrack = resolveAnnouncementTrack(item);
      if (trackFilter !== 'ALL' && itemTrack !== trackFilter && itemTrack !== 'ALL') return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (
        (trackFilter === 'BOARDS' || trackFilter === 'ALL') &&
        itemTrack === 'BOARDS' &&
        classFilter !== 'ALL' &&
        item.targetClass &&
        item.targetClass.toUpperCase() !== 'ALL' &&
        item.targetClass !== classFilter
      ) {
        return false;
      }
      return true;
    });
    return sortAnnouncementsByIstSchedule(filtered, nowMs);
  }, [announcements, trackFilter, categoryFilter, classFilter, nowMs]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCategory('MOCK_TEST');
    setTargetTrack('BOARDS');
    setTargetClass('CLASS_12');
    setGatePaper('ALL');
    setScheduledDate('');
    setTimeSlot('Opens at 2:00 PM IST');
    setLinkedTestId('');
    setOpensAt('');
    setClosesAt('');
    setIsPinned(false);
    setErrorMsg(null);
  };

  const startEditing = (item: AcademicAnnouncementItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setDescription(item.description);
    setCategory((item.category as AnnouncementCategory) || 'MOCK_TEST');
    setTargetTrack(resolveAnnouncementTrack(item));
    setTargetClass(item.targetClass || 'ALL');
    setGatePaper(item.gatePaper || item.linkedTest?.gatePaper || 'ALL');
    setScheduledDate(item.scheduledDate ? item.scheduledDate.slice(0, 10) : '');
    setTimeSlot(item.timeSlot || '');
    setLinkedTestId(item.linkedTestId || '');
    setOpensAt(toIstDatetimeLocalValue(item.linkedTest?.opensAt));
    setClosesAt(toIstDatetimeLocalValue(item.closesAt));
    setIsPinned(Boolean(item.isPinned));
    setErrorMsg(null);
    setShowCreateForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !description.trim()) {
      setErrorMsg('Please enter both a title and announcement details.');
      return;
    }
    const linkedObj = allOfficialTests.find((t) => t.id === linkedTestId);
    const linkedIsCompetitive = linkedObj?.examCategory === 'GATE' || linkedObj?.examCategory === 'JEE_MAINS' || linkedObj?.examCategory === 'IIT_JAM';
    const payload = {
      title: title.trim(),
      description: description.trim(),
      category,
      targetTrack,
      targetClass: targetTrack === 'BOARDS' ? targetClass : 'ALL',
      gatePaper: targetTrack === 'GATE' ? gatePaper : null,
      scheduledDate: scheduledDate || null,
      closesAt: fromIstDatetimeLocalValue(closesAt),
      timeSlot: timeSlot.trim() || null,
      actionUrl: linkedTestId
        ? `${linkedIsCompetitive ? '/test-series' : '/academics/test-series'}?testId=${encodeURIComponent(linkedTestId)}`
        : null,
      linkedTestId: linkedTestId || null,
      ...(isTeacherOrAdmin && linkedTestId ? { opensAt: fromIstDatetimeLocalValue(opensAt) } : {}),
      isPinned,
    };
    try {
      setSaving(true);
      if (editingId) {
        const updated = await updateAnnouncementApi(editingId, payload);
        setAnnouncements((prev) => prev.map((a) => (a.id === editingId ? updated : a)));
      } else {
        const created = await createAnnouncementApi(payload);
        setAnnouncements((prev) => [created, ...prev]);
      }
      resetForm();
      setShowCreateForm(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save announcement.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (item: AcademicAnnouncementItem) => {
    setErrorMsg(null);
    try {
      const updated = await updateAnnouncementApi(item.id, { isPinned: !item.isPinned });
      setAnnouncements((prev) => prev.map((a) => (a.id === item.id ? updated : a)));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update pin state.');
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await deleteAnnouncementApi(id);
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete announcement.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50/40 via-white to-slate-100 flex flex-col">
      <Navbar />

      {/* Header Banner */}
      <section className="bg-gradient-to-br from-amber-950 via-orange-950 to-slate-900 text-white py-9 sm:py-12 px-4">
        <div className="max-w-5xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </Link>

            {canCreateAnnouncement ? (
              <button
                type="button"
                onClick={() => {
                  if (showCreateForm) {
                    resetForm();
                    setShowCreateForm(false);
                  } else {
                    resetForm();
                    setShowCreateForm(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-amber-950 text-xs font-extrabold hover:bg-amber-50 transition-colors cursor-pointer shadow-sm"
              >
                {showCreateForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{showCreateForm ? 'Close Form' : 'Add New Announcement'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-amber-100 text-xs font-semibold">
                Faculty &amp; Admin Schedule Notice Board
              </span>
            )}
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-bold mb-3">
            <Megaphone className="w-3.5 h-3.5" />
            <span>Announcements &amp; Test Schedule</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
            Upcoming Tests, Scheduled Mocks &amp; Announcements
          </h1>
          <p className="mt-2.5 text-xs sm:text-sm text-amber-100/90 max-w-2xl leading-relaxed">
            Personalized timetable of upcoming mocks, proctored papers, skill sessions, and syllabus plans tailored to your enrolled tracks.
          </p>
        </div>
      </section>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Signed-in User / Admin Create or Edit Announcement Form */}
        {canCreateAnnouncement && showCreateForm && (
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border-2 border-amber-300 shadow-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-600" />
                <span>
                  {editingId
                    ? 'Edit Scheduled Test or Announcement'
                    : 'Publish Scheduled Test or Academic Announcement'}
                </span>
              </h2>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Announcement / Test Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Class 12 Python & SQL Proctored Test"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="PROCTORED_TEST">Proctored Test</option>
                  <option value="MOCK_TEST">Mock Test</option>
                  <option value="PLAN">Academic Plan</option>
                  <option value="NOTICE">General Notice</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Target Track *
                </label>
                <select
                  value={targetTrack}
                  onChange={(e) => {
                    const nextTrack = e.target.value as AnnouncementTrack;
                    setTargetTrack(nextTrack);
                    setLinkedTestId('');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {TARGET_TRACK_OPTIONS.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              {targetTrack === 'BOARDS' && (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Target Class / Stream
                  </label>
                  <select
                    value={targetClass}
                    onChange={(e) => setTargetClass(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {TARGET_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {formatAcademicClassLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetTrack === 'GATE' && (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    GATE Paper Scope
                  </label>
                  <select
                    value={gatePaper}
                    onChange={(e) => setGatePaper(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {GATE_PAPER_SCOPES.map((gp) => (
                      <option key={gp} value={gp}>
                        {gp === 'ALL'
                          ? 'All GATE Branches'
                          : gp === 'ENG_MATH'
                          ? 'Common Eng. Maths'
                          : `GATE ${gp}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Scheduled Date (Optional)
                </label>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Time Window (Optional)
                </label>
                <input
                  type="text"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  placeholder="e.g. 10:00 AM – 11:30 AM"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Link to Test Series Test (Optional)
                </label>
                <select
                  value={linkedTestId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLinkedTestId(nextId);
                    const found = linkableTestsForSelectedTrack.find((t) => t.id === nextId);
                    if (found?.opensAt) {
                      setOpensAt(toIstDatetimeLocalValue(found.opensAt));
                    } else if (!opensAt && scheduledDate) {
                      setOpensAt(`${scheduledDate}T14:00`);
                    }
                    if (found?.gatePaper && targetTrack === 'GATE') {
                      setGatePaper(found.gatePaper);
                    }
                    if (found?.academicClass && targetTrack === 'BOARDS') {
                      setTargetClass(found.academicClass);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">Not Linked (Notice / Locked)</option>
                  {linkableTestsForSelectedTrack.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.durationMinutes} mins)
                    </option>
                  ))}
                </select>
              </div>

              {isTeacherOrAdmin && linkedTestId && (
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Test Opening Date &amp; Time (IST)
                      </label>
                      {opensAt && (
                        <button
                          type="button"
                          onClick={() => setOpensAt('')}
                          className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Unlock Now
                        </button>
                      )}
                    </div>
                    <input
                      type="datetime-local"
                      value={opensAt}
                      onChange={(e) => setOpensAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50/40 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Schedule End Time (Optional, IST)
                      </label>
                      {closesAt && (
                        <button
                          type="button"
                          onClick={() => setClosesAt('')}
                          className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Clear End Time
                        </button>
                      )}
                    </div>
                    <input
                      type="datetime-local"
                      value={closesAt}
                      onChange={(e) => setClosesAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      After this time, unattempted tests lock in Schedule (Test Series stays open).
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Syllabus, Instructions &amp; Plan Details *
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mention syllabus chapters, proctoring guidelines, answer sheet upload instructions, etc."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {isTeacherOrAdmin ? (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Pin this announcement to top</span>
                </label>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Posting as {user?.name || 'Signed-in User'}
                </span>
              )}

              <button
                type="submit"
                disabled={saving}
                className={`relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-extrabold disabled:opacity-75 transition-all cursor-pointer ${
                  saving ? 'bg-slate-900 cursor-wait scale-[0.98]' : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {saving ? (
                  <ActionButtonLoadingContent tone="amber" label="Saving..." size="xs" />
                ) : (
                  <span>
                    {editingId
                      ? 'Save Changes'
                      : 'Publish Announcement'}
                  </span>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Track Filter Pills + Category & Class Filters */}
        {(isTeacherOrAdmin || studentTrackPills.length > 1) && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTrackFilter('ALL')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                trackFilter === 'ALL'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-400'
              }`}
            >
              {isTeacherOrAdmin ? 'All Tracks' : 'All My Updates'}
            </button>
            {studentTrackPills.filter((t) => t.code !== 'ALL').map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() => setTrackFilter(t.code)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                  trackFilter === t.code
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-indigo-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: 'ALL', label: 'All Updates' },
              { key: 'PROCTORED_TEST', label: 'Proctored Tests' },
              { key: 'MOCK_TEST', label: 'Mock Tests' },
              { key: 'PLAN', label: 'Plans' },
              { key: 'NOTICE', label: 'Notices' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setCategoryFilter(tab.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  categoryFilter === tab.key
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-amber-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(!user || isTeacherOrAdmin) && (trackFilter === 'ALL' || trackFilter === 'BOARDS') ? (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Class:
              </span>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {TARGET_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {formatAcademicClassLabel(c)}
                  </option>
                ))}
              </select>
            </div>
          ) : user && !isTeacherOrAdmin ? (
            <span className="px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-extrabold">
              Showing:{' '}
              {[
                user.targetExam === 'GATE'
                  ? `GATE ${user.gateSubject || ''}`.trim()
                  : user.targetExam === 'JEE_MAINS'
                  ? 'JEE Mains'
                  : user.targetExam === 'IIT_JAM'
                  ? 'IIT JAM'
                  : null,
                user.academicClass ? formatAcademicClassLabel(user.academicClass) : null,
                user.targetExam === 'SKILLS' ? 'Skill Courses' : null,
              ]
                .filter(Boolean)
                .join(' + ') || 'Your Enrolled Tracks'}
            </span>
          ) : null}
        </div>

        {/* Announcements List */}
        {loading ? (
          <AnnouncementListSkeleton count={4} />
        ) : filteredAnnouncements.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-amber-300 p-10 text-center space-y-2.5">
            <Megaphone className="w-8 h-8 text-amber-500 mx-auto" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-800">
              No Scheduled Tests or Announcements Yet
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Upcoming proctored exams, mock test schedules, and study plans posted by faculty will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredAnnouncements.map((item) => {
              const meta = CATEGORY_META[item.category] || CATEGORY_META.MOCK_TEST;
              const cal = formatCalendarBadge(item.scheduledDate);
              const dayStatus = classifyAnnouncementDay(item, nowMs);
              const isAttempted = Boolean(item.linkedTest?.isAttempted);
              const isScheduledFuture = Boolean(
                item.linkedTest?.opensAt && nowMs < new Date(item.linkedTest.opensAt).getTime()
              );
              const isScheduleExpired = Boolean(
                item.closesAt && nowMs > new Date(item.closesAt).getTime()
              );
              const isTimeLocked = !isTeacherOrAdmin && isScheduledFuture;
              const isEndLockedForStudent = !isTeacherOrAdmin && !isAttempted && isScheduleExpired;
              const trackBadge = formatTrackBadgeLabel(item);
              const isCompetitiveLinked =
                item.linkedTest?.examCategory === 'GATE' || item.linkedTest?.examCategory === 'JEE_MAINS' || item.linkedTest?.examCategory === 'IIT_JAM';
              const testSeriesPath = isCompetitiveLinked ? '/test-series' : '/academics/test-series';
              const reportCardsPath = isCompetitiveLinked ? '/report-cards' : '/academics/report-cards';
              const needsProPass = Boolean(
                item.linkedTest &&
                  !isTeacherOrAdmin &&
                  !item.linkedTest.isFree &&
                  isCompetitiveLinked &&
                  !hasExamPassAccess(user, item.linkedTest.examCategory)
              );

              return (
                <article
                  key={item.id}
                  className={`relative rounded-2xl border p-4 sm:p-5 shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isAttempted
                      ? 'bg-white border-emerald-300'
                      : isScheduleExpired
                      ? 'bg-slate-50/80 border-slate-300 opacity-90'
                      : dayStatus === 'TODAY'
                      ? 'bg-white border-amber-400 ring-2 ring-amber-400/40 hover:border-amber-300'
                      : dayStatus === 'PAST'
                      ? 'bg-white border-slate-200/80 opacity-85 hover:border-amber-300'
                      : 'bg-white border-slate-200 hover:border-amber-300'
                  }`}
                >
                  {isAttempted && <DoneHangTag />}
                  <div className={`flex items-start gap-3.5 min-w-0 ${isAttempted ? 'pr-12 sm:pr-0' : ''}`}>
                    <div
                      className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-xs ${meta.dateBgClass}`}
                    >
                      {cal ? (
                        <>
                          <span className="text-lg font-black leading-none">{cal.day}</span>
                          <span className="text-[10px] font-bold uppercase tracking-wider mt-0.5">
                            {cal.month}
                          </span>
                        </>
                      ) : (
                        <Megaphone className="w-5 h-5" />
                      )}
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {dayStatus === 'TODAY' && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-black">
                            TODAY
                          </span>
                        )}
                        {dayStatus === 'PAST' && (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[11px] font-extrabold">
                            PAST DATE
                          </span>
                        )}
                        {item.linkedTest ? (
                          isAttempted ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-black inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              DONE
                            </span>
                          ) : isScheduledFuture ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1">
                              <Lock className="w-3 h-3 text-amber-400" />
                              {isTeacherOrAdmin ? 'SCHEDULED • LOCKED' : 'LOCKED'}
                            </span>
                          ) : isScheduleExpired ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1">
                              <Lock className="w-3 h-3 text-amber-400" />
                              {isTeacherOrAdmin ? 'ENDED • CLOSED FOR STUDENTS' : 'CLOSED'}
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold">
                              {dayStatus === 'PAST' ? 'AVAILABLE TO PRACTICE' : 'LIVE TEST'}
                            </span>
                          )
                        ) : (item.category === 'MOCK_TEST' || item.category === 'PROCTORED_TEST') ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-bold">
                            LOCKED
                          </span>
                        ) : null}
                        {isAttempted && item.linkedTest?.latestAttempt && (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-black">
                            Marks: {Number(item.linkedTest.latestAttempt.score.toFixed(2))} / {item.linkedTest.latestAttempt.maxMarks}
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${trackBadge.className}`}
                        >
                          {trackBadge.label}
                        </span>
                        {item.timeSlot && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                            <Clock className="w-3 h-3" />
                            {item.timeSlot}
                          </span>
                        )}
                        {item.closesAt && !isAttempted && !isScheduleExpired && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-extrabold">
                            Ends {formatIstUnlockLabel(item.closesAt)} IST
                          </span>
                        )}
                        {item.isPinned && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">
                            <Pin className="w-3 h-3" />
                            Pinned
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.linkedTest ? (
                      isScheduledFuture ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            title={`Locked until ${formatIstUnlockLabel(item.linkedTest.opensAt)} IST`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-extrabold cursor-not-allowed"
                          >
                            <Lock className="w-3.5 h-3.5 text-amber-600" />
                            <span>Locked &bull; Opens {formatIstUnlockLabel(item.linkedTest.opensAt)} IST</span>
                          </span>
                          {isTeacherOrAdmin && !isTimeLocked && (
                            <Link
                              to={`${testSeriesPath}?testId=${encodeURIComponent(item.linkedTest.id)}`}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white text-[11px] font-bold hover:bg-indigo-700 transition-colors"
                              title="Staff preview only — students remain locked until scheduled time"
                            >
                              <span>Staff Preview</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          )}
                        </div>
                      ) : isEndLockedForStudent ? (
                        <div className="flex flex-col items-start sm:items-end gap-1">
                          <span
                            title={`Schedule window closed at ${formatIstUnlockLabel(item.closesAt)} IST`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 text-xs font-extrabold cursor-not-allowed"
                          >
                            <Lock className="w-3.5 h-3.5 text-rose-600" />
                            <span>Closed &bull; Ended {formatIstUnlockLabel(item.closesAt)} IST</span>
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400">
                            Window closed (Available in Test Series)
                          </span>
                        </div>
                      ) : isAttempted && isScheduleExpired && !isTeacherOrAdmin ? (
                        <div className="flex flex-col items-stretch sm:items-end gap-1.5 w-full sm:w-auto">
                          <span className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 text-xs font-extrabold">
                            <Lock className="w-3.5 h-3.5 text-slate-500" />
                            <span>Done &bull; Closed</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            {item.linkedTest?.latestAttempt?.reportCardId && (
                              <Link
                                to={`${reportCardsPath}?reportId=${encodeURIComponent(item.linkedTest.latestAttempt.reportCardId)}`}
                                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-extrabold transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Inspect</span>
                              </Link>
                            )}
                            <Link
                              to={reportCardsPath}
                              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold transition-colors"
                            >
                              <BarChart3 className="w-3.5 h-3.5" />
                              <span>Report</span>
                            </Link>
                          </div>
                        </div>
                      ) : needsProPass ? (
                        <Link
                          to="/pricing"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black transition-colors shadow-xs"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Pro Pass Required · Unlock</span>
                        </Link>
                      ) : isAttempted ? (
                        <div className="flex flex-col items-stretch sm:items-end gap-1.5 w-full sm:w-auto">
                          <button
                            type="button"
                            disabled={openingAnnouncementId === item.id}
                            onClick={async () => {
                              const testId = item.linkedTest!.id;
                              const targetExamCat = item.linkedTest!.examCategory || 'OTHER';
                              if (!user) {
                                setPendingAnnouncementLaunch({ announcementId: item.id, testId, examCategory: targetExamCat });
                                return;
                              }
                              try {
                                setOpeningAnnouncementId(item.id);
                                setQuickStartPortalMode(isCompetitiveLinked ? 'COMPETITIVE' : 'ACADEMICS');
                                const res = await fetchOfficialTestByIdApi(testId);
                                if (res?.test) {
                                  setQuickStartTest(res.test);
                                } else {
                                  navigate(`${testSeriesPath}?testId=${encodeURIComponent(testId)}`);
                                }
                              } catch {
                                navigate(`${testSeriesPath}?testId=${encodeURIComponent(testId)}`);
                              } finally {
                                setOpeningAnnouncementId(null);
                              }
                            }}
                            className={`relative overflow-hidden inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-extrabold transition-all shadow-xs cursor-pointer ${
                              openingAnnouncementId === item.id
                                ? 'bg-slate-900 cursor-wait scale-[0.98]'
                                : 'bg-emerald-600 hover:bg-emerald-700'
                            }`}
                          >
                            {openingAnnouncementId === item.id ? (
                              <ActionButtonLoadingContent tone="emerald" label="Opening Test..." size="xs" />
                            ) : (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Re-attempt</span>
                              </>
                            )}
                          </button>

                          <div className="flex items-center gap-1.5">
                            {item.linkedTest?.latestAttempt?.reportCardId && (
                              <Link
                                to={`${reportCardsPath}?reportId=${encodeURIComponent(item.linkedTest.latestAttempt.reportCardId)}`}
                                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-extrabold transition-colors"
                                title="Inspect full question-by-question marks & solutions"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Inspect</span>
                              </Link>
                            )}
                            <Link
                              to={reportCardsPath}
                              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-extrabold transition-colors"
                              title="Open Reports & Analytics"
                            >
                              <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Report</span>
                            </Link>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={openingAnnouncementId === item.id}
                          onClick={async () => {
                            const testId = item.linkedTest!.id;
                            const targetExamCat = item.linkedTest!.examCategory || 'OTHER';
                            if (!user) {
                              setPendingAnnouncementLaunch({ announcementId: item.id, testId, examCategory: targetExamCat });
                              return;
                            }
                            try {
                              setOpeningAnnouncementId(item.id);
                              setQuickStartPortalMode(isCompetitiveLinked ? 'COMPETITIVE' : 'ACADEMICS');
                              const res = await fetchOfficialTestByIdApi(testId);
                              if (res?.test) {
                                setQuickStartTest(res.test);
                              } else {
                                navigate(`${testSeriesPath}?testId=${encodeURIComponent(testId)}`);
                              }
                            } catch {
                              navigate(`${testSeriesPath}?testId=${encodeURIComponent(testId)}`);
                            } finally {
                              setOpeningAnnouncementId(null);
                            }
                          }}
                          className={`relative overflow-hidden inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-extrabold transition-all shadow-xs cursor-pointer ${
                            openingAnnouncementId === item.id
                              ? 'bg-slate-900 cursor-wait scale-[0.98]'
                              : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          {openingAnnouncementId === item.id ? (
                            <ActionButtonLoadingContent tone="emerald" label="Opening Test..." size="xs" />
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Go to Test</span>
                            </>
                          )}
                        </button>
                      )
                    ) : (item.category === 'MOCK_TEST' || item.category === 'PROCTORED_TEST') ? (
                      <span
                        title="Locked by faculty"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 text-xs font-bold cursor-not-allowed"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Locked</span>
                      </span>
                    ) : item.actionUrl && /^(\/(?!\/)|https?:\/\/)/i.test(item.actionUrl.trim()) ? (
                      item.actionUrl.trim().startsWith('/') ? (
                        <Link
                          to={item.actionUrl.trim()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-extrabold hover:bg-amber-700 transition-colors"
                        >
                          <span>Open Portal</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      ) : (
                        <a
                          href={item.actionUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-extrabold hover:bg-amber-700 transition-colors"
                        >
                          <span>Open Portal</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      )
                    ) : null}

                    {(isTeacherOrAdmin || item.createdById === user?.id) && (
                      <>
                        <button
                          type="button"
                          onClick={() => startEditing(item)}
                          title="Edit announcement"
                          className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-amber-700 hover:border-amber-300 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {isTeacherOrAdmin && (
                          <button
                            type="button"
                            onClick={() => handleTogglePin(item)}
                            title={item.isPinned ? 'Unpin' : 'Pin to top'}
                            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                              item.isPinned
                                ? 'bg-amber-50 border-amber-300 text-amber-700'
                                : 'bg-white border-slate-200 text-slate-500 hover:text-amber-700'
                            }`}
                          >
                            <Pin className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          title="Delete announcement"
                          className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <QuickStartSheet
        isOpen={Boolean(quickStartTest)}
        testData={quickStartTest}
        portalMode={quickStartPortalMode}
        onClose={() => setQuickStartTest(null)}
      />

      <AuthGateModal
        open={Boolean(pendingAnnouncementLaunch)}
        title="Sign in to Start Scheduled Test"
        description="Sign in with your Google email ID to attempt this scheduled test directly."
        onClose={() => setPendingAnnouncementLaunch(null)}
        onAuthenticated={async () => {
          const target = pendingAnnouncementLaunch;
          setPendingAnnouncementLaunch(null);
          if (!target) return;
          const isComp = target.examCategory === 'GATE' || target.examCategory === 'JEE_MAINS' || target.examCategory === 'IIT_JAM';
          const fallbackPath = isComp ? '/test-series' : '/academics/test-series';
          try {
            setOpeningAnnouncementId(target.announcementId);
            setQuickStartPortalMode(isComp ? 'COMPETITIVE' : 'ACADEMICS');
            const res = await fetchOfficialTestByIdApi(target.testId);
            if (res?.test) {
              setQuickStartTest(res.test);
            } else {
              navigate(`${fallbackPath}?testId=${encodeURIComponent(target.testId)}`);
            }
          } catch {
            navigate(`${fallbackPath}?testId=${encodeURIComponent(target.testId)}`);
          } finally {
            setOpeningAnnouncementId(null);
          }
        }}
      />
    </div>
  );
}
