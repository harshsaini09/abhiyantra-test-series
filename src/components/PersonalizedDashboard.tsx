import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Calendar,
  ChevronRight,
  Clock,
  Code2,
  FileCheck2,
  Flame,
  FolderGit2,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  Megaphone,
  Play,
  RotateCcw,
  School,
  ShieldCheck,
  Sparkles,
  Terminal,
  Video,
  Wrench,
} from 'lucide-react';
import Navbar from './Navbar';
import { DoneHangTag, DoneMiniTag } from './DoneHangTag';
import GamificationStrip from './GamificationStrip';
import CountdownAndLeaderboard from './CountdownAndLeaderboard';
import NearMissNudges from './NearMissNudges';
import { GamesForExamSection } from './GamesForExamSection';
import AajKePyqReelsStrip from './AajKePyqReelsStrip';
import { useAuth } from '../context/AuthContext';
import { prefetchRouteChunk } from '../App';
import { hasInProgressTest } from '../utils/storage';
import { ACTIVE_GATE_PAPERS, formatGatePaperLabel } from '../utils/gatePapers';
import { ACADEMIC_CLASS_OPTIONS, formatAcademicClassLabel } from '../utils/academicClasses';
import { formatPassScopeLabel, hasExamPassAccess, hasJamLecturesAccess } from '../utils/passAccess';
import {
  classifyAnnouncementDay,
  filterTodayAndUpcomingAnnouncements,
  getIstDateKey,
} from '../utils/announcementSchedule';
import {
  clearDashboardHomeCache,
  fetchDashboardHomeApi,
  getCachedDashboardHome,
} from '../utils/api';
import { useLivePlanCatalog } from '../utils/useLivePlans';
import type { AcademicClassCode, DashboardHomePayload, DashboardTrack, LeaderboardPayload, TargetExamTrack } from '../types';

function formatCountdown(targetIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((new Date(targetIso).getTime() - nowMs) / 1000));
  if (diffSec <= 0) return '00:00';
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatScheduledBadge(iso: string | null): { day: string; month: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    day: d.toLocaleDateString('en-US', { day: '2-digit', timeZone: 'UTC' }),
    month: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase(),
  };
}

interface ScheduleGridItem {
  id: string;
  title: string;
  description: string;
  targetClass: string;
  scheduledDate: string | null;
  closesAt?: string | null;
  timeSlot: string | null;
  isPinned?: boolean;
  createdAt?: string;
  linkedTest?: {
    id: string;
    totalMarks: number;
    durationMinutes: number;
    opensAt: string | null;
    isAttempted?: boolean;
  } | null;
}

function formatIstEndShort(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

function AnnouncementScheduleGrid({
  items,
  nowMs,
  isStaff,
  testSeriesPath,
  browseLabel,
  emptyDescription,
  hasPastAnnouncements = false,
  accent = 'amber',
}: {
  items: ScheduleGridItem[];
  nowMs: number;
  isStaff: boolean;
  testSeriesPath: string;
  browseLabel: string;
  emptyDescription: string;
  hasPastAnnouncements?: boolean;
  accent?: 'amber' | 'indigo';
}) {
  const upcomingSchedule = filterTodayAndUpcomingAnnouncements(items, nowMs);
  const topAnn = upcomingSchedule[0] || null;
  const topStatus = topAnn ? classifyAnnouncementDay(topAnn, nowMs) : null;
  const linked = topAnn?.linkedTest;
  const isHeroAttempted = Boolean(linked?.isAttempted);
  const opensAtMs = linked?.opensAt ? new Date(linked.opensAt).getTime() : 0;
  const closesAtMs = topAnn?.closesAt ? new Date(topAnn.closesAt).getTime() : 0;
  const isFutureLocked = Boolean(opensAtMs && opensAtMs > nowMs && !isStaff);
  const isEndLocked = Boolean(!isHeroAttempted && closesAtMs && nowMs > closesAtMs && !isStaff);
  const isLocked = isFutureLocked || isEndLocked;
  const topBadge = topAnn ? formatScheduledBadge(topAnn.scheduledDate) : null;
  const upcomingList = upcomingSchedule.slice(0, 3);

  const isIndigo = accent === 'indigo';
  const heroBorder = isIndigo ? 'border-indigo-200' : 'border-amber-200';
  const iconAccent = isIndigo ? 'text-indigo-600' : 'text-amber-600';
  const linkAccent = isIndigo ? 'text-indigo-700' : 'text-amber-700';
  const todayCardBg = isIndigo
    ? 'bg-indigo-50/80 hover:bg-indigo-100/70 border-indigo-200'
    : 'bg-amber-50/80 hover:bg-amber-100/70 border-amber-200';
  const defaultCardHover = isIndigo ? 'hover:bg-indigo-50/60' : 'hover:bg-amber-50/60';
  const todayBadgeBg = isIndigo ? 'bg-indigo-600 text-white' : 'bg-amber-600 text-white';
  const upcomingBadgeBg = isIndigo ? 'bg-indigo-100 text-indigo-800' : 'bg-amber-100 text-amber-800';

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3">
      {!topAnn ? (
        <div className="md:col-span-7 p-3 sm:p-3.5 rounded-xl sm:rounded-2xl bg-white border-2 border-slate-200 shadow-2xs flex flex-col justify-between space-y-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-100 border border-slate-200 text-slate-700">
                <Calendar className={`w-3 h-3 ${iconAccent}`} />
                <span>NO TEST SCHEDULED TODAY</span>
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">No Test Scheduled Today</h2>
            <p className="text-xs text-slate-600 line-clamp-2">{emptyDescription}</p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Link
              to={testSeriesPath}
              onTouchStart={() => prefetchRouteChunk(testSeriesPath)}
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition"
            >
              <span>{browseLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/announcements"
              onTouchStart={() => prefetchRouteChunk('/announcements')}
              className="min-h-[42px] inline-flex items-center justify-center px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
            >
              Past Schedule
            </Link>
          </div>
        </div>
      ) : (
        (() => {
          const isTodayHero = topStatus === 'TODAY';
          return (
            <div className={`relative md:col-span-7 p-3 sm:p-3.5 rounded-xl sm:rounded-2xl border-2 ${isHeroAttempted ? 'bg-white border-emerald-300' : isEndLocked ? 'bg-slate-50/90 border-slate-300' : `bg-white ${heroBorder}`} shadow-2xs flex flex-col justify-between space-y-2`}>
              {isHeroAttempted && <DoneHangTag />}
              <div className={`space-y-1.5 ${isHeroAttempted ? 'pr-12' : ''}`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                      isHeroAttempted
                        ? 'bg-emerald-600 text-white'
                        : isEndLocked
                        ? 'bg-slate-800 text-white'
                        : isFutureLocked
                        ? isTodayHero
                          ? 'bg-amber-50 border border-amber-200 text-amber-800'
                          : 'bg-indigo-50 border border-indigo-200 text-indigo-800'
                        : 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                    }`}
                  >
                    {isHeroAttempted ? (
                      <span>✓ DONE • {isTodayHero ? 'COMPLETED TODAY' : 'COMPLETED'}</span>
                    ) : isEndLocked ? (
                      <>
                        <Lock className="w-3 h-3 text-amber-400" />
                        <span>LOCKED • Ended {formatIstEndShort(topAnn.closesAt)} IST</span>
                      </>
                    ) : isFutureLocked ? (
                      <>
                        <Lock className="w-3 h-3" />{' '}
                        {isTodayHero
                          ? `TODAY • Opens in ${formatCountdown(linked!.opensAt!, nowMs)}`
                          : `NEXT UPCOMING${topBadge ? ` • ${topBadge.day} ${topBadge.month}` : ''} • Opens in ${formatCountdown(linked!.opensAt!, nowMs)}`}
                      </>
                    ) : isTodayHero ? (
                      <span>
                        LIVE TODAY • {topAnn.closesAt ? `Ends ${formatIstEndShort(topAnn.closesAt)} IST` : topAnn.timeSlot || 'READY NOW'}
                      </span>
                    ) : (
                      <span>
                        NEXT UPCOMING{topBadge ? ` • ${topBadge.day} ${topBadge.month}` : ''} • {topAnn.timeSlot || 'SCHEDULED'}
                      </span>
                    )}
                  </span>
                  {linked && (
                    <span className="text-[11px] font-bold text-slate-500">
                      {linked.totalMarks} Marks • {linked.durationMinutes}m
                    </span>
                  )}
                </div>

                <h2 className="text-base sm:text-lg font-black text-slate-900">{topAnn.title}</h2>
                <p className="text-xs text-slate-600 line-clamp-2">{topAnn.description}</p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {isEndLocked ? (
                  <span
                    className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs font-black cursor-not-allowed"
                    title={`Locked in Schedule after ${formatIstEndShort(topAnn.closesAt)} IST`}
                  >
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                    <span>Schedule Locked (Ended {formatIstEndShort(topAnn.closesAt)} IST)</span>
                  </span>
                ) : (
                  <Link
                    to={
                      linked && !isLocked
                        ? `${testSeriesPath}?testId=${encodeURIComponent(linked.id)}`
                        : testSeriesPath
                    }
                    onTouchStart={() => prefetchRouteChunk(testSeriesPath)}
                    className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition"
                  >
                    <span>{linked && !isLocked ? 'Go to Test' : browseLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
                <Link
                  to="/announcements"
                  onTouchStart={() => prefetchRouteChunk('/announcements')}
                  className="min-h-[38px] inline-flex items-center justify-center px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
                >
                  Schedule
                </Link>
              </div>
            </div>
          );
        })()
      )}

      <div className="md:col-span-5 p-3 sm:p-3.5 rounded-xl sm:rounded-2xl bg-white border border-slate-200 space-y-2 min-w-0">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
            <Megaphone className={`w-3.5 h-3.5 ${iconAccent}`} />
            Upcoming Plan
          </h3>
          <Link to="/announcements" className={`text-[11px] font-bold ${linkAccent} hover:underline`}>
            Full List →
          </Link>
        </div>

        {upcomingList.length === 0 ? (
          <div className="py-3 text-center space-y-1">
            <p className="text-xs text-slate-500">No upcoming tests scheduled right now.</p>
            {hasPastAnnouncements && (
              <Link to="/announcements" className={`inline-block text-[11px] font-bold ${linkAccent} hover:underline`}>
                View Past Schedule →
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            {upcomingList.map((item) => {
              const badge = formatScheduledBadge(item.scheduledDate);
              const isTodayItem = classifyAnnouncementDay(item, nowMs) === 'TODAY';
              const isItemEndLocked = Boolean(
                !item.linkedTest?.isAttempted &&
                  item.closesAt &&
                  nowMs > new Date(item.closesAt).getTime() &&
                  !isStaff
              );
              return (
                <Link
                  key={item.id}
                  to="/announcements"
                  className={`flex items-center gap-2 p-1.5 sm:p-2 rounded-xl border transition min-w-0 ${
                    isItemEndLocked
                      ? 'bg-slate-100/80 border-slate-200 opacity-80'
                      : isTodayItem
                      ? todayCardBg
                      : `bg-slate-50 ${defaultCardHover} border-slate-100`
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex flex-col items-center justify-center shrink-0 leading-none ${
                      isTodayItem ? todayBadgeBg : upcomingBadgeBg
                    }`}
                  >
                    <span className="text-xs font-black">{badge ? badge.day : '•'}</span>
                    <span className="text-[9px] font-bold">{badge ? badge.month : 'PLAN'}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                        {isTodayItem && !isItemEndLocked && (
                          <span className={`px-1.5 py-0.2 rounded text-[9px] font-black shrink-0 ${todayBadgeBg}`}>
                            TODAY
                          </span>
                        )}
                      </div>
                      {item.linkedTest?.isAttempted ? (
                        <DoneMiniTag />
                      ) : isItemEndLocked ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 text-[9px] font-black shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          <span>LOCKED</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{item.timeSlot || item.targetClass}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export const PersonalizedDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user, targetExam, saveOnboarding } = useAuth();
  const { planMap } = useLivePlanCatalog();
  const cacheKeySuffix = user
    ? `${user.id || user.email}_${user.hasCompletedTrackOnboarding ? 'on' : 'off'}_${user.targetExam || 'NONE'}_${user.gateSubject || 'NONE'}_${user.academicClass || 'NONE'}`
    : 'me';
  const [data, setData] = useState<DashboardHomePayload | null>(() =>
    user ? getCachedDashboardHome(cacheKeySuffix) : null
  );
  const [loading, setLoading] = useState<boolean>(() =>
    user ? !getCachedDashboardHome(cacheKeySuffix) : true
  );
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeFilter, setActiveFilter] = useState<'ALL' | DashboardTrack>('ALL');
  const [showResumeCbt] = useState(() => hasInProgressTest());

  // Multi-select Combo Track Picker state
  const [pickSchool, setPickSchool] = useState(false);
  const [pickedClass, setPickedClass] = useState<AcademicClassCode | null>(null);
  const [pickComp, setPickComp] = useState<'NONE' | 'JEE_MAINS' | 'GATE' | 'IIT_JAM'>('NONE');
  const [selectedGatePaper, setSelectedGatePaper] = useState<string>('DA');
  const [pickSkills, setPickSkills] = useState(false);
  const [savingOnboarding, setSavingOnboarding] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  // One-time Combo Adder for existing single-track users
  const [comboAddMode, setComboAddMode] = useState<'NONE' | 'ADD_COMPETITIVE'>('NONE');
  const [comboCompChoice, setComboCompChoice] = useState<'JEE_MAINS' | 'GATE' | 'IIT_JAM'>('JEE_MAINS');
  const [comboGatePaper, setComboGatePaper] = useState<string>('DA');
  const [savingComboAdd, setSavingComboAdd] = useState(false);
  const [comboAddError, setComboAddError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (forceRefresh = false) => {
      if (!user) return;
      const cachedSnapshot = !forceRefresh ? getCachedDashboardHome(cacheKeySuffix) : null;
      if (cachedSnapshot) {
        setData(cachedSnapshot);
        setLoading(false);
      } else {
        setData(null);
        setLoading(true);
      }
      try {
        setError(null);
        const res = await fetchDashboardHomeApi({
          forceRefresh,
          cacheKeySuffix,
        });
        setData(res);
      } catch (err: any) {
        if (!cachedSnapshot) {
          setError(err?.message || 'Could not load your dashboard.');
        }
      } finally {
        setLoading(false);
      }
    },
    [user, cacheKeySuffix]
  );

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  // 1-second tick only when a live countdown is visible (pending sheet upload or locked scheduled test)
  const hasLiveTimer = Boolean(
    data?.boards?.pendingUpload ||
      data?.boards?.announcements?.some(
        (a) => a.linkedTest?.opensAt && new Date(a.linkedTest.opensAt).getTime() > nowMs
      ) ||
      data?.competitive?.announcements?.some(
        (a) => a.linkedTest?.opensAt && new Date(a.linkedTest.opensAt).getTime() > nowMs
      ) ||
      data?.competitive?.scheduledTests?.some(
        (t) => t.opensAt && new Date(t.opensAt).getTime() > nowMs
      )
  );
  useEffect(() => {
    if (!hasLiveTimer) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasLiveTimer]);

  const handleSaveComboOnboarding = async () => {
    setPickerError(null);
    if (!pickSchool && pickComp === 'NONE' && !pickSkills) {
      setPickerError('Please choose at least one study focus (School/College, Competitive, or Skill Courses).');
      return;
    }
    if (pickSchool && !pickedClass) {
      setPickerError('Please select your exact School / College class (e.g. Class 10, Class 12, or B.Tech).');
      return;
    }
    const targetExam: TargetExamTrack =
      pickComp === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : pickComp === 'IIT_JAM'
        ? 'IIT_JAM'
        : pickComp === 'GATE'
        ? 'GATE'
        : pickSchool
        ? 'OTHER'
        : 'SKILLS';

    try {
      setSavingOnboarding(true);
      await saveOnboarding({
        targetExam,
        gateSubject: targetExam === 'GATE' ? selectedGatePaper : null,
        academicClass: pickSchool ? pickedClass : null,
        includeSkills: pickSkills,
      });
      clearDashboardHomeCache();
      await loadDashboard(true);
    } catch (err: any) {
      setPickerError(err?.message || 'Could not save your preferences.');
    } finally {
      setSavingOnboarding(false);
    }
  };

  const handleSaveComboAddition = async () => {
    setComboAddError(null);
    try {
      setSavingComboAdd(true);
      if (comboAddMode === 'ADD_COMPETITIVE') {
        await saveOnboarding({
          targetExam: comboCompChoice,
          gateSubject: comboCompChoice === 'GATE' ? comboGatePaper : null,
        });
      }
      setComboAddMode('NONE');
      clearDashboardHomeCache();
      await loadDashboard(true);
    } catch (err: any) {
      setComboAddError(err?.message || 'Could not update your combo enrollment.');
    } finally {
      setSavingComboAdd(false);
    }
  };

  const firstName = useMemo(() => {
    const raw = (user?.name || 'Student').trim();
    return raw.split(/\s+/)[0] || 'Student';
  }, [user?.name]);
  const [leaderboardState, setLeaderboardState] = useState<LeaderboardPayload | null>(null);

  const tracks = data?.activeTracks || [];
  const showTrackPills = tracks.length > 1;
  const shouldShowBoards = tracks.includes('BOARDS') && (activeFilter === 'ALL' || activeFilter === 'BOARDS');
  const shouldShowSkills = tracks.includes('SKILLS') && (activeFilter === 'ALL' || activeFilter === 'SKILLS');
  const shouldShowComp = tracks.includes('COMPETITIVE') && (activeFilter === 'ALL' || activeFilter === 'COMPETITIVE');

  const trackTitle = useMemo(() => {
    if (data?.isStaff) return 'Faculty & Admin Command';
    const clsLabel = data?.academicClass ? formatAcademicClassLabel(data.academicClass) : null;
    if (tracks.length > 1) {
      return clsLabel && tracks.includes('COMPETITIVE')
        ? `${clsLabel} + ${data?.competitive?.examCategory === 'JEE_MAINS' ? 'JEE Mains' : data?.competitive?.examCategory === 'IIT_JAM' ? 'IIT JAM' : `GATE ${data?.competitive?.gatePaper || ''}`.trim()}`
        : 'My Learning Hub';
    }
    if (tracks[0] === 'BOARDS') return clsLabel ? `${clsLabel} Hub` : 'School & College Hub';
    if (tracks[0] === 'SKILLS') return 'Coding & Skills Workspace';
    if (tracks[0] === 'COMPETITIVE') {
      if (data?.competitive?.examCategory === 'JEE_MAINS') return 'JEE Mains Prep Hub';
      if (data?.competitive?.examCategory === 'IIT_JAM') return 'IIT JAM Prep Hub';
      if (data?.competitive?.gatePaper) return `GATE ${data.competitive.gatePaper} Command`;
      return 'Competitive Exam Hub';
    }
    return 'Personal Workspace';
  }, [data, tracks]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      {/* Urgent: In-progress CBT Test */}
      {showResumeCbt && (
        <div className="bg-amber-50 border-b border-amber-200 px-3.5 py-2.5">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-amber-900 min-w-0">
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span className="text-xs sm:text-sm font-bold truncate">
                In-progress CBT mock detected — resume from your saved timer.
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/test')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer shrink-0"
            >
              Resume Test <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-5 py-2.5 sm:py-4 space-y-2.5 sm:space-y-3.5">
        {/* Greeting Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500">Welcome back, {firstName}</p>
            <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight truncate">
              {trackTitle}
            </h1>
          </div>
          {!loading && data && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-extrabold text-slate-700 shrink-0 shadow-2xs">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {data.isStaff
                  ? 'Faculty'
                  : [
                      data.academicClass ? formatAcademicClassLabel(data.academicClass) : null,
                      data.targetExam === 'GATE' && data.gateSubject
                        ? `GATE ${data.gateSubject}`
                        : data.targetExam === 'JEE_MAINS'
                        ? 'JEE Mains'
                        : data.targetExam === 'IIT_JAM'
                        ? 'IIT JAM'
                        : !data.academicClass && data.targetExam === 'OTHER'
                        ? 'Boards Track'
                        : null,
                      !data.academicClass && tracks.includes('SKILLS') && data.targetExam === 'SKILLS'
                        ? 'Skill Lab'
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' • ') || 'New Student'}
              </span>
            </span>
          )}
        </div>

        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-center py-1">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-indigo-200/80 shadow-2xs text-xs font-extrabold text-indigo-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                <span>Loading your dashboard...</span>
              </div>
            </div>
            <div className="h-40 rounded-2xl bg-slate-200/70 animate-pulse" />
            <div className="grid grid-cols-3 gap-2.5">
              <div className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
              <div className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
              <div className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            </div>
            <div className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          </div>
        )}

        {/* Error Fallback */}
        {!loading && error && (
          <div className="p-5 rounded-2xl bg-white border border-rose-200 text-center space-y-3">
            <p className="text-sm font-bold text-rose-700">{error}</p>
            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* 1-Time Multi-Select Combo Setup shown ONLY to Students until confirmed */}
        {!loading && data && !data.isStaff && data.needsTrackPicker && (
          <section className="p-4 sm:p-6 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-4">
            <div className="text-center space-y-1">
              <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-extrabold uppercase tracking-wider">
                <Sparkles className="w-3 h-3" /> Student Setup
              </span>
              <h2 className="text-base sm:text-xl font-black text-slate-900">
                What are you studying for?
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto">
                Select 1 or combine tracks (for example: <strong>Class 12 + JEE Mains</strong> or <strong>B.Tech + GATE</strong>). Your home screen &amp; tests stay strictly isolated to your choices.
              </p>
            </div>

            {pickerError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 text-center">
                {pickerError}
              </div>
            )}

            <div className="space-y-3">
              {/* 1. School / College (Class-segregated) */}
              <div
                className={`rounded-2xl border-2 p-4 transition ${
                  pickSchool ? 'border-amber-500 bg-amber-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setPickSchool((p) => !p)}
                  className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                      <School className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-black text-slate-900">School / College</p>
                      <p className="text-[11px] text-slate-500">
                        Class 8th–12th Board mocks, 2:00 PM schedule &amp; written sheet scan
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-[11px] font-black shrink-0 ${
                      pickSchool ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {pickSchool ? 'Selected ✓' : '+ Add'}
                  </span>
                </button>

                {pickSchool && (
                  <div className="mt-3 pt-3 border-t border-amber-200/80 space-y-2">
                    <p className="text-[11px] font-extrabold text-amber-900 uppercase tracking-wider">
                      Select Your Exact Class (1-Time Lock):
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {ACADEMIC_CLASS_OPTIONS.map((cls) => {
                        const active = pickedClass === cls.code;
                        return (
                          <button
                            key={cls.code}
                            type="button"
                            onClick={() => setPickedClass(cls.code)}
                            className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                              active
                                ? 'bg-amber-600 border-amber-700 text-white shadow-xs'
                                : 'bg-white border-amber-200/80 text-slate-800 hover:bg-amber-50'
                            }`}
                          >
                            <p className="text-xs font-black">{cls.label}</p>
                            <p className={`text-[10px] truncate ${active ? 'text-amber-100' : 'text-slate-500'}`}>
                              {cls.subtitle}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Competitive Exam (GATE / JEE Mains) */}
              <div
                className={`rounded-2xl border-2 p-4 transition ${
                  pickComp !== 'NONE' ? 'border-indigo-600 bg-indigo-50/30' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 rounded-xl bg-indigo-100 text-indigo-800 shrink-0">
                      <GraduationCap className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-black text-slate-900">Competitive Exam (Optional)</p>
                      <p className="text-[11px] text-slate-500">
                        Combine with Class 11/12/B.Tech or prepare exclusively (strict single-exam lock)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPickComp((prev) => (prev === 'JEE_MAINS' ? 'NONE' : 'JEE_MAINS'))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                        pickComp === 'JEE_MAINS'
                          ? 'bg-cyan-600 border-cyan-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-cyan-50'
                      }`}
                    >
                      JEE Mains
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickComp((prev) => (prev === 'IIT_JAM' ? 'NONE' : 'IIT_JAM'))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                        pickComp === 'IIT_JAM'
                          ? 'bg-violet-600 border-violet-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-violet-50'
                      }`}
                    >
                      IIT JAM
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickComp((prev) => (prev === 'GATE' ? 'NONE' : 'GATE'))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                        pickComp === 'GATE'
                          ? 'bg-indigo-600 border-indigo-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-indigo-50'
                      }`}
                    >
                      GATE
                    </button>
                  </div>
                </div>

                {pickComp === 'GATE' && (
                  <div className="mt-3 pt-3 border-t border-indigo-200/80 space-y-2">
                    <p className="text-[11px] font-extrabold text-indigo-900 uppercase tracking-wider">
                      Select Your GATE Core Paper Branch:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {ACTIVE_GATE_PAPERS.map((paper) => (
                        <button
                          key={paper.code}
                          type="button"
                          onClick={() => setSelectedGatePaper(paper.code)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            selectedGatePaper === paper.code
                              ? 'bg-indigo-600 border-indigo-700 text-white'
                              : 'bg-white border-indigo-200 text-slate-800 hover:bg-indigo-50'
                          }`}
                        >
                          <p className="text-xs font-black">
                            {paper.emoji} {paper.code}
                          </p>
                          <p className={`text-[10px] truncate ${selectedGatePaper === paper.code ? 'text-indigo-100' : 'text-slate-500'}`}>
                            {formatGatePaperLabel(paper.code)}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Skill Courses & Python Lab */}
              <button
                type="button"
                onClick={() => setPickSkills((p) => !p)}
                className={`w-full rounded-2xl border-2 p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                  pickSkills ? 'border-emerald-600 bg-emerald-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-emerald-100 text-emerald-800 shrink-0">
                    <Code2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-slate-900">Skill Courses &amp; Python Lab</p>
                    <p className="text-[11px] text-slate-500">
                      Video lectures, in-browser Python compiler &amp; GitHub workspace
                    </p>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-black shrink-0 ${
                    pickSkills ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {pickSkills ? 'Included ✓' : '+ Add'}
                </span>
              </button>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                disabled={savingOnboarding}
                onClick={() => void handleSaveComboOnboarding()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-black shadow-md transition cursor-pointer disabled:opacity-60"
              >
                {savingOnboarding && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save &amp; Open My Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        )}

        {/* 1-Time Combo Helper for Existing Single-Track Students */}
        {!loading && data && !data.needsTrackPicker && !data.isStaff && (
          <>
            {/* Existing School/Board student who wants to add JEE Mains / GATE */}
            {(data.targetExam === 'OTHER' || data.targetExam === 'SKILLS') && (
              <div className="p-3 rounded-2xl bg-white border border-indigo-200/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">
                    Also preparing for JEE Mains or GATE alongside your studies?
                  </p>
                  <button
                    type="button"
                    onClick={() => setComboAddMode((m) => (m === 'ADD_COMPETITIVE' ? 'NONE' : 'ADD_COMPETITIVE'))}
                    className="px-3 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-extrabold cursor-pointer"
                  >
                    {comboAddMode === 'ADD_COMPETITIVE' ? 'Cancel' : '+ Add Competitive Exam'}
                  </button>
                </div>
                {comboAddMode === 'ADD_COMPETITIVE' && (
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    {comboAddError && <p className="text-xs font-bold text-rose-600">{comboAddError}</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setComboCompChoice('JEE_MAINS')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          comboCompChoice === 'JEE_MAINS'
                            ? 'bg-cyan-600 border-cyan-700 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        JEE Mains
                      </button>
                      <button
                        type="button"
                        onClick={() => setComboCompChoice('IIT_JAM')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          comboCompChoice === 'IIT_JAM'
                            ? 'bg-violet-600 border-violet-700 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        IIT JAM
                      </button>
                      <button
                        type="button"
                        onClick={() => setComboCompChoice('GATE')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          comboCompChoice === 'GATE'
                            ? 'bg-indigo-600 border-indigo-700 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        GATE
                      </button>
                      {comboCompChoice === 'GATE' &&
                        ACTIVE_GATE_PAPERS.map((p) => (
                          <button
                            key={p.code}
                            type="button"
                            onClick={() => setComboGatePaper(p.code)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer ${
                              comboGatePaper === p.code
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {p.code}
                          </button>
                        ))}
                    </div>
                    <button
                      type="button"
                      disabled={savingComboAdd}
                      onClick={() => void handleSaveComboAddition()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                    >
                      {savingComboAdd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        Lock &amp; Add {comboCompChoice === 'JEE_MAINS' ? 'JEE Mains' : comboCompChoice === 'IIT_JAM' ? 'IIT JAM' : `GATE ${comboGatePaper}`}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Staff / Admin Quick Control Strip */}
        {!loading && data?.isStaff && data.staffSummary && (
          <section className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm w-full max-w-full min-w-0 overflow-hidden">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-300 shrink-0">
                <FileCheck2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black truncate">
                  {data.staffSummary.pendingEvaluationsCount} Pending Grading
                  <span className="text-slate-400 font-semibold"> · {data.staffSummary.totalPublishedTests} Published Tests</span>
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto min-w-0">
              {(() => {
                const gradingPath =
                  data.staffSummary.pendingGradingPortal === 'COMPETITIVE'
                    ? '/competitive/test-series'
                    : '/academics/test-series';
                const gradingHref = `${gradingPath}?filter=pending-grading`;
                const pendingCount = data.staffSummary.pendingEvaluationsCount || 0;
                return (
                  <Link
                    to={gradingHref}
                    onMouseEnter={() => prefetchRouteChunk(gradingPath)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black transition whitespace-nowrap inline-flex items-center justify-center gap-1"
                  >
                    <span>Grade Sheets</span>
                    {pendingCount > 0 && (
                      <span className="px-1.5 rounded-full bg-slate-950/15 text-slate-950 text-[10px] font-black">
                        {pendingCount}
                      </span>
                    )}
                  </Link>
                );
              })()}
              <Link
                to="/academics/my-tests"
                onMouseEnter={() => prefetchRouteChunk('/academics/my-tests')}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-black transition whitespace-nowrap text-center"
              >
                AI Prompt &amp; Tests
              </Link>
              {(data.role === 'ADMIN' || user?.role === 'ADMIN') && (
                <Link
                  to="/question-bank"
                  onMouseEnter={() => prefetchRouteChunk('/question-bank')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black transition whitespace-nowrap text-center"
                >
                  Question Bank
                </Link>
              )}
              {(data.role === 'ADMIN' || user?.role === 'ADMIN') && (
                <Link
                  to="/admin/payments"
                  onMouseEnter={() => prefetchRouteChunk('/admin/payments')}
                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-black transition whitespace-nowrap text-center"
                >
                  Payments &amp; Users
                </Link>
              )}
              <Link
                to="/jam/lectures"
                onMouseEnter={() => prefetchRouteChunk('/jam/lectures')}
                className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-black transition whitespace-nowrap text-center"
              >
                JAM Lectures
              </Link>
              <Link
                to="/announcements"
                onMouseEnter={() => prefetchRouteChunk('/announcements')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-[11px] font-bold transition whitespace-nowrap text-center"
              >
                Announcements
              </Link>
            </div>
          </section>
        )}

        {/* Admin All-Exams & All-Classes Leaderboard Explorer */}
        {!loading && data?.isStaff && (data.role === 'ADMIN' || user?.role === 'ADMIN') && (
          <CountdownAndLeaderboard
            isAdminView
            examCategory="OTHER"
            academicClass="CLASS_12"
            availableTracks={[
              { key: 'GATE', label: 'GATE' },
              { key: 'IIT_JAM', label: 'IIT JAM' },
              { key: 'JEE_MAINS', label: 'JEE Mains' },
              { key: 'OTHER', label: 'School & College' },
            ]}
          />
        )}

        {/* Multi-Track Filter Pills (ONLY rendered when user genuinely has > 1 active track) */}
        {!loading && showTrackPills && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveFilter('ALL')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                activeFilter === 'ALL'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              All Active ({tracks.length})
            </button>
            {tracks.includes('BOARDS') && (
              <button
                type="button"
                onClick={() => setActiveFilter('BOARDS')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  activeFilter === 'BOARDS'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-amber-50'
                }`}
              >
                School &amp; College
              </button>
            )}
            {tracks.includes('SKILLS') && (
              <button
                type="button"
                onClick={() => setActiveFilter('SKILLS')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  activeFilter === 'SKILLS'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50'
                }`}
              >
                Skill Courses
              </button>
            )}
            {tracks.includes('COMPETITIVE') && (
              <button
                type="button"
                onClick={() => setActiveFilter('COMPETITIVE')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  activeFilter === 'COMPETITIVE'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50'
                }`}
              >
                Competitive
              </button>
            )}
          </div>
        )}

        {/* ═══════════════ PHASE 1 & 2 GAMIFICATION: STREAK, XP, GOAL, COUNTDOWN, LEADERBOARD ═══════════════ */}
        {!loading && data && !data.isStaff && !data.needsTrackPicker && data.gamification && (
          <div className="space-y-2 sm:space-y-2.5">
            <NearMissNudges
              gamification={data.gamification}
              leaderboard={leaderboardState}
              quickPracticePath={
                tracks.includes('COMPETITIVE')
                  ? '/test-series'
                  : tracks.includes('BOARDS')
                  ? '/academics/test-series'
                  : '/skills/playground'
              }
            />
            <GamificationStrip
              summary={data.gamification}
              quickPracticePath={
                tracks.includes('COMPETITIVE')
                  ? '/test-series'
                  : tracks.includes('BOARDS')
                  ? '/academics/test-series'
                  : '/skills/playground'
              }
              onUpdated={(next) => setData((prev) => (prev ? { ...prev, gamification: next } : prev))}
            />
            {(shouldShowComp || shouldShowBoards) && (
              <CountdownAndLeaderboard
              countdownSyllabus={data.countdownSyllabus}
              academicClass={data.academicClass}
              examCategory={
                shouldShowBoards &&
                (data.boards?.stats?.testsAttempted || 0) > 0 &&
                (data.competitive?.stats?.testsAttempted || 0) === 0
                  ? 'OTHER'
                  : data.competitive?.examCategory ||
                    (data.targetExam && data.targetExam !== 'SKILLS' ? data.targetExam : 'OTHER')
              }
              availableTracks={[
                ...(shouldShowComp && data.competitive?.examCategory
                  ? [
                      {
                        key: data.competitive.examCategory,
                        label:
                          data.competitive.examCategory === 'IIT_JAM'
                            ? 'IIT JAM'
                            : data.competitive.examCategory === 'JEE_MAINS'
                            ? 'JEE Mains'
                            : 'GATE',
                      },
                    ]
                  : []),
                ...(shouldShowBoards
                  ? [
                      {
                        key: 'OTHER',
                        label: data.academicClass
                          ? formatAcademicClassLabel(data.academicClass)
                          : 'Boards',
                      },
                    ]
                  : []),
              ]}
              onLeaderboardLoaded={setLeaderboardState}
            />
            )}
          </div>
        )}

        {/* ═══════════════ TRACK 1: SCHOOL & COLLEGE BOARDS ═══════════════ */}
        {!loading && shouldShowBoards && data?.boards && (
          <section className="space-y-2.5">
            {/* Urgent Pending Answer Sheet Scan Banner */}
            {data.boards.pendingUpload && (
              <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/20 text-[10px] font-extrabold uppercase tracking-wider">
                    <Clock className="w-3 h-3" /> Upload Window •{' '}
                    {formatCountdown(data.boards.pendingUpload.uploadDeadlineAt, nowMs)} left
                  </span>
                  <p className="text-xs sm:text-sm font-black mt-1 truncate">
                    {data.boards.pendingUpload.testTitle}
                  </p>
                  <p className="text-[11px] text-amber-50">
                    Upload your combined Main Answer Sheet PDF before the timer expires
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/academics/report-cards')}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-50 text-amber-800 text-xs font-black shrink-0 shadow-sm cursor-pointer"
                >
                  Upload PDF →
                </button>
              </div>
            )}

            {/* Primary Board Hero + Upcoming Schedule */}
            {/* Featured Announcement + Upcoming 3-Item Schedule */}
            <AnnouncementScheduleGrid
              items={data.boards.announcements}
              nowMs={nowMs}
              isStaff={data.isStaff}
              testSeriesPath={shouldShowComp ? '/test-series?exam=OTHER' : '/academics/test-series'}
              browseLabel="Browse Board Tests"
              emptyDescription="There is no scheduled test today or upcoming right now. Practice any past unit test or board mock anytime in Board Tests."
              hasPastAnnouncements={data.boards.hasPastAnnouncements}
              accent="amber"
            />

            {/* Quick Action Tiles */}
            <div className="grid grid-cols-2 gap-2">
              <Link
                to={shouldShowComp ? '/test-series?exam=OTHER' : '/academics/test-series'}
                onTouchStart={() => prefetchRouteChunk('/test-series')}
                className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-amber-300 transition space-y-0.5 min-h-[64px]"
              >
                <Layers className="w-4 h-4 text-amber-600" />
                <p className="text-xs sm:text-sm font-black text-slate-900">Board Tests</p>
                <p className="text-[11px] text-slate-500 truncate">All unit papers</p>
              </Link>
              <Link
                to={shouldShowComp ? '/report-cards' : '/academics/report-cards'}
                onTouchStart={() => prefetchRouteChunk('/report-cards')}
                className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-amber-300 transition space-y-0.5 min-h-[64px]"
              >
                <Award className="w-4 h-4 text-amber-600" />
                <p className="text-xs sm:text-sm font-black text-slate-900">Report Cards</p>
                <p className="text-[11px] text-slate-500 truncate">
                  {data.boards.stats.testsAttempted} tests • {data.boards.stats.avgScorePercent}%
                </p>
              </Link>
            </div>

            {/* Latest Recent Board Results */}
            {data.boards.recentReports.length > 0 && (
              <div className="p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                    Recent Board Attempts &amp; Evaluations
                  </h3>
                  <Link to="/academics/report-cards" className="text-[11px] font-bold text-amber-700">
                    All Reports →
                  </Link>
                </div>
                <div className="space-y-2">
                  {data.boards.recentReports.slice(0, 2).map((rep) => (
                    <Link
                      key={rep.id}
                      to="/academics/report-cards"
                      className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100/80 border border-slate-100 flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{rep.testTitle}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          Score: {rep.totalScore}/{rep.maxScore}
                          {rep.answerSheet?.reviewedAt
                            ? rep.answerSheet.teacherScore !== null &&
                              rep.answerSheet.teacherScore !== undefined &&
                              Math.abs(rep.answerSheet.teacherScore - rep.totalScore) > 0.01
                              ? ` • Faculty Checked (${rep.answerSheet.teacherScore})`
                              : ' • Faculty Checked ✓'
                            : rep.answerSheet
                            ? ` • Sheet ${rep.answerSheet.status}`
                            : ''}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ═══════════════ TRACK 2: SKILL COURSES & PYTHON LAB ═══════════════ */}
        {!loading && shouldShowSkills && data?.skills && (
          <section className="space-y-3.5">
            {data.skills.enrolledCourses.length > 0 ? (
              (() => {
                const primary = data.skills!.enrolledCourses[0];
                return (
                  <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 text-white shadow-lg space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider">
                        Enrolled • {primary.title}
                      </span>
                      <span className="text-xs font-black text-emerald-400">
                        {primary.completedLessons} / {primary.totalLessons} Lessons ({primary.percent}%)
                      </span>
                    </div>

                    <div>
                      <p className="text-[11px] text-slate-400 font-semibold">
                        {primary.nextLesson?.moduleTitle || primary.category}
                      </p>
                      <h2 className="text-base sm:text-lg font-black text-white mt-0.5">
                        {primary.nextLesson ? primary.nextLesson.title : `Continue ${primary.title}`}
                      </h2>
                    </div>

                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                        style={{ width: `${primary.percent}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Link
                        to={`/skills/course/${primary.slug}`}
                        onTouchStart={() => prefetchRouteChunk(`/skills/course/${primary.slug}`)}
                        className="flex-1 min-w-[160px] min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Resume Lecture</span>
                      </Link>
                      <Link
                        to="/skills/playground"
                        onTouchStart={() => prefetchRouteChunk('/skills/playground')}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold transition"
                      >
                        <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Python IDE</span>
                      </Link>
                      <Link
                        to="/announcements"
                        onTouchStart={() => prefetchRouteChunk('/announcements')}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-bold transition"
                      >
                        <Megaphone className="w-3.5 h-3.5" />
                        <span>Schedule</span>
                      </Link>
                    </div>
                  </div>
                );
              })()
            ) : data.skills.suggestedCourse ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 text-white shadow-lg space-y-3">
                <span className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider">
                  Recommended Skill Course
                </span>
                <div>
                  <h2 className="text-base sm:text-lg font-black">{data.skills.suggestedCourse.title}</h2>
                  <p className="text-xs text-slate-300 mt-1 line-clamp-2">
                    {data.skills.suggestedCourse.subtitle ||
                      'Start watching video lectures and practicing in the built-in Python IDE.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/skills/course/${data.skills.suggestedCourse.slug}`}
                    className="flex-1 min-w-[160px] min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Open Course</span>
                  </Link>
                  <Link
                    to="/skills/playground"
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold transition"
                  >
                    <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Python IDE</span>
                  </Link>
                </div>
              </div>
            ) : null}

            {/* Recent Coding Projects + Quick Skill Shortcuts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                    Recent Saved Code
                  </h3>
                  <Link to="/skills/dashboard" className="text-[11px] font-bold text-emerald-700">
                    Coding Hub →
                  </Link>
                </div>

                {data.skills.recentProjects.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    No saved Python projects yet. Open the in-browser IDE to save &amp; sync your code.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {data.skills.recentProjects.map((proj) => (
                      <Link
                        key={proj.id}
                        to={`/skills/playground/${proj.id}`}
                        className="p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50/60 border border-slate-100 flex items-center justify-between gap-2 transition"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-mono font-bold text-slate-800 truncate">
                            {proj.title}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {proj.language}
                            {proj.githubRepoName ? ` • GitHub: ${proj.githubRepoName}` : ''}
                          </p>
                        </div>
                        <span className="text-[11px] font-bold text-emerald-700 shrink-0">Open →</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/skills"
                  onTouchStart={() => prefetchRouteChunk('/skills')}
                  className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 transition space-y-1 flex flex-col justify-between"
                >
                  <Code2 className="w-4 h-4 text-emerald-600" />
                  <div>
                    <p className="text-xs sm:text-sm font-black text-slate-900">All Courses</p>
                    <p className="text-[11px] text-slate-500">
                      {data.skills.totalCompletedLessons} lessons completed
                    </p>
                  </div>
                </Link>
                <Link
                  to="/skills/dashboard"
                  onTouchStart={() => prefetchRouteChunk('/skills/dashboard')}
                  className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 transition space-y-1 flex flex-col justify-between"
                >
                  <FolderGit2 className="w-4 h-4 text-emerald-600" />
                  <div>
                    <p className="text-xs sm:text-sm font-black text-slate-900">GitHub Workspace</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {data.skills.githubStudentRepo || 'Private student repo'}
                    </p>
                  </div>
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* ═══════════════ TRACK 3: COMPETITIVE EXAMS (GATE / JEE) ═══════════════ */}
        {!loading && shouldShowComp && data?.competitive && (
          <section className="space-y-2.5">
            {/* Hero Recommended Mock */}
            <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white shadow-md space-y-2">
              {(() => {
                const topTest = data.competitive!.recommendedTests[0];
                return (
                  <>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 text-[10px] font-extrabold uppercase tracking-wider">
                        {data.competitive!.examCategory === 'JEE_MAINS'
                          ? 'JEE Mains Track'
                          : data.competitive!.examCategory === 'IIT_JAM'
                          ? 'IIT JAM Track'
                          : data.competitive!.gatePaper
                          ? `GATE ${data.competitive!.gatePaper} Track`
                          : 'GATE Prep'}
                      </span>
                      {topTest && (
                        <span className="text-[11px] font-bold text-indigo-200">
                          {topTest.totalQuestions} Qs • {topTest.durationMinutes}m
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="text-base sm:text-lg font-black text-white">
                        {topTest
                          ? topTest.title
                          : `Practice ${data.competitive!.examCategory === 'JEE_MAINS' ? 'JEE Mains' : data.competitive!.examCategory === 'IIT_JAM' ? 'IIT JAM' : 'GATE'} Mock Series`}
                      </h2>
                      <p className="text-xs text-indigo-200 mt-0.5">
                        Real CBT exam interface, accuracy analytics &amp; weak-topic review.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <Link
                        to="/test-series"
                        onTouchStart={() => prefetchRouteChunk('/test-series')}
                        className="flex-1 min-w-[140px] min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-950 text-xs font-black transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Open Mock Series</span>
                      </Link>
                      {data.competitive!.examCategory === 'IIT_JAM' && (
                        <Link
                          to="/jam/lectures"
                          onTouchStart={() => prefetchRouteChunk('/jam/lectures')}
                          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-black transition"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Video Lectures</span>
                        </Link>
                      )}
                      <Link
                        to="/bloomscroll"
                        onTouchStart={() => prefetchRouteChunk('/bloomscroll')}
                        className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black transition"
                      >
                        <Flame className="w-3.5 h-3.5" />
                        <span>Bloomscroll</span>
                      </Link>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Exam-Specific Pro Pass Unlock Prompt */}
            {!data.isStaff && (!hasExamPassAccess(user, data.competitive!.examCategory) || (data.competitive!.examCategory === 'IIT_JAM' && !hasJamLecturesAccess(user))) && (() => {
              const compExam = data.competitive!.examCategory;
              const examName = compExam === 'JEE_MAINS' ? 'JEE Mains' : compExam === 'IIT_JAM' ? 'IIT JAM' : 'GATE';
              const isJamTestsOnly = compExam === 'IIT_JAM' && hasExamPassAccess(user, 'IIT_JAM') && !hasJamLecturesAccess(user);
              const jamTestsPrice = planMap['jam-complete-pass']?.price ?? 99;
              const jamComboPrice = planMap['jam-lectures-combo-pass']?.price ?? 299;
              const compPassPrice =
                compExam === 'JEE_MAINS'
                  ? planMap['jee-complete-pass']?.price ?? 299
                  : compExam === 'IIT_JAM'
                  ? jamTestsPrice
                  : planMap['gate-complete-pass']?.price ?? 299;
              const passPrice = isJamTestsOnly ? `₹${jamComboPrice}` : compExam === 'IIT_JAM' ? `₹${jamTestsPrice} / ₹${jamComboPrice}` : `₹${compPassPrice}`;
              return (
                <div className="p-3 sm:p-3.5 rounded-xl sm:rounded-2xl bg-gradient-to-r from-amber-50 via-white to-indigo-50 border border-amber-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                      <Lock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-black text-slate-900">
                        {isJamTestsOnly
                          ? `Upgrade to IIT JAM Video Lectures + Tests Combo (₹${jamComboPrice})`
                          : compExam === 'IIT_JAM'
                          ? `Unlock IIT JAM Test Series (₹${jamTestsPrice}) or Complete Combo (₹${jamComboPrice})`
                          : `Unlock ${examName} Pro Pass (${passPrice})`}
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {isJamTestsOnly
                          ? `Your ₹${jamTestsPrice} IIT JAM Test Series Pass is active. Upgrade to the ₹${jamComboPrice} Combo Pass for all upcoming & live video lectures.`
                          : user?.isSubscribed
                          ? `Your ${formatPassScopeLabel(user)} remains preserved. Unlocking ${examName} paid access requires its separate pass.`
                          : compExam === 'IIT_JAM'
                          ? `Choose ₹${jamTestsPrice} for Test Series only, or ₹${jamComboPrice} for Video Lectures + Test Series Combo.`
                          : `Get full access to all ${examName} mock tests, AI weak-topic diagnosis, and custom builder.`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                    {!user?.isSubscribed && (
                      <Link
                        to="/store#promo"
                        onTouchStart={() => prefetchRouteChunk('/store')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-extrabold transition shrink-0 whitespace-nowrap"
                      >
                        <span>Promo Code?</span>
                      </Link>
                    )}
                    <Link
                      to={compExam === 'IIT_JAM' ? '/pricing?exam=IIT_JAM' : '/pricing'}
                      onTouchStart={() => prefetchRouteChunk('/pricing')}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition shrink-0 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isJamTestsOnly ? `Upgrade Combo (₹${jamComboPrice})` : compExam === 'IIT_JAM' ? `View ₹${jamTestsPrice} / ₹${jamComboPrice} Plans` : `Upgrade for ${passPrice}`}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })()}

            {/* IIT JAM Exclusive: Video Lectures & Linked Practice Card */}
            {(data.competitive.examCategory === 'IIT_JAM' || (data.isStaff && targetExam === 'IIT_JAM')) && (
              <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-violet-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                    <Video className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-sm font-black text-slate-900">
                        IIT JAM Video Lectures &amp; Linked Tests
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-violet-50 border border-violet-200 text-violet-700 text-[10px] font-extrabold">
                        {(data.competitive.jamLectures?.lessonsCount || 0) > 0
                          ? `${data.competitive.jamLectures?.lessonsCount} Lectures • ${data.competitive.jamLectures?.linkedTestsCount || 0} Linked Tests`
                          : 'IIT JAM Only'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-1">
                      {data.competitive.jamLectures?.featuredCourse
                        ? `${data.competitive.jamLectures.featuredCourse.title}${data.competitive.jamLectures.featuredCourse.firstLessonTitle ? ` — ${data.competitive.jamLectures.featuredCourse.firstLessonTitle}` : ''}`
                        : 'Watch recorded concept lectures and jump directly to each topic’s linked Test Series paper.'}
                    </p>
                  </div>
                </div>
                <Link
                  to={
                    data.competitive.jamLectures?.featuredCourse
                      ? `/jam/lectures/${data.competitive.jamLectures.featuredCourse.slug}`
                      : '/jam/lectures'
                  }
                  onTouchStart={() => prefetchRouteChunk('/jam/lectures')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black transition shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{data.isStaff ? 'Manage / Watch Lectures' : 'Watch Lectures'}</span>
                </Link>
              </div>
            )}

            {/* Featured Competitive Scheduled Test + Upcoming Plan */}
            {(() => {
              const compItems: ScheduleGridItem[] =
                data.competitive!.announcements && data.competitive!.announcements.length > 0
                  ? data.competitive!.announcements
                  : (data.competitive!.scheduledTests || []).map((t) => {
                      const istKey = getIstDateKey(t.opensAt);
                      const parsedOpens = new Date(t.opensAt);
                      const opensTime = !Number.isNaN(parsedOpens.getTime())
                        ? parsedOpens.toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            hour: 'numeric',
                            minute: '2-digit',
                            hour12: true,
                          })
                        : null;
                      return {
                        id: t.id,
                        title: t.title,
                        description: `${t.subject || t.examCategory} • ${t.totalQuestions} Qs • ${t.durationMinutes} mins • ${t.totalMarks} Marks`,
                        targetClass: 'ALL',
                        scheduledDate: istKey ? `${istKey}T00:00:00.000Z` : t.opensAt,
                        timeSlot: opensTime
                          ? `Opens ${opensTime} IST • ${t.durationMinutes} mins • ${t.totalMarks} Marks`
                          : `${t.durationMinutes} mins • ${t.totalMarks} Marks`,
                        linkedTest: {
                          id: t.id,
                          totalMarks: t.totalMarks,
                          durationMinutes: t.durationMinutes,
                          opensAt: t.opensAt,
                          isAttempted: (t as any).isAttempted,
                        },
                      };
                    });
              return (
                <AnnouncementScheduleGrid
                  items={compItems}
                  nowMs={nowMs}
                  isStaff={data.isStaff}
                  testSeriesPath="/test-series"
                  browseLabel={data.competitive!.examCategory === 'JEE_MAINS' ? 'Browse JEE Mocks' : data.competitive!.examCategory === 'IIT_JAM' ? 'Browse IIT JAM Mocks' : 'Browse GATE Mocks'}
                  emptyDescription={`There is no scheduled ${data.competitive!.examCategory === 'JEE_MAINS' ? 'JEE Mains' : data.competitive!.examCategory === 'IIT_JAM' ? 'IIT JAM' : 'GATE'} test today right now. Practice any live mock series anytime.`}
                  accent="indigo"
                />
              );
            })()}

            {/* 4 Micro-Analytics Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Avg Accuracy</p>
                <p className="text-base sm:text-lg font-black text-indigo-600 mt-0.5">
                  {data.competitive.stats.avgAccuracy}%
                </p>
                <p className="text-[11px] text-slate-500">
                  Avg score {data.competitive.stats.avgScorePercent}%
                </p>
              </div>
              <div className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Tests Taken</p>
                <p className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
                  {data.competitive.stats.testsAttempted}
                </p>
                <p className="text-[11px] text-slate-500">
                  {data.competitive.examCategory === 'JEE_MAINS' ? 'JEE Mains' : data.competitive.examCategory === 'IIT_JAM' ? 'IIT JAM' : 'GATE'} scope
                </p>
              </div>
              <Link
                to="/report-cards?tab=mistakes"
                className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-rose-300 transition"
              >
                <p className="text-[10px] font-bold text-slate-500 uppercase">Mistakes</p>
                <p className="text-base sm:text-lg font-black text-rose-600 mt-0.5">
                  {data.competitive.stats.mistakesCount}
                </p>
                <p className="text-[11px] text-rose-600 font-bold">Review Qs →</p>
              </Link>
              <Link
                to="/report-cards?tab=bookmarks"
                className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-amber-300 transition"
              >
                <p className="text-[10px] font-bold text-slate-500 uppercase">Bookmarks</p>
                <p className="text-base sm:text-lg font-black text-amber-600 mt-0.5">
                  {data.competitive.stats.bookmarksCount}
                </p>
                <p className="text-[11px] text-slate-500">Saved items</p>
              </Link>
            </div>

            {/* Competitive Quick Launch Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <Link
                to="/custom-builder"
                onTouchStart={() => prefetchRouteChunk('/custom-builder')}
                className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition space-y-0.5"
              >
                <Wrench className="w-4 h-4 text-indigo-600" />
                <p className="text-xs sm:text-sm font-black text-slate-900">Builder</p>
                <p className="text-[11px] text-slate-500 truncate">Custom mock</p>
              </Link>
              <Link
                to="/report-cards"
                onTouchStart={() => prefetchRouteChunk('/report-cards')}
                className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition space-y-0.5"
              >
                <Calendar className="w-4 h-4 text-indigo-600" />
                <p className="text-xs sm:text-sm font-black text-slate-900">Reports</p>
                <p className="text-[11px] text-slate-500 truncate">Full analytics</p>
              </Link>
            </div>
          </section>
        )}
        <AajKePyqReelsStrip />
        <GamesForExamSection />
      </main>
    </div>
  );
};

export default PersonalizedDashboard;
