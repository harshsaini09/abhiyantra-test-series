import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload,
  Copy,
  Download,
  Play,
  Clock,
  CheckCircle,
  AlertCircle,
  BookOpen,
  ClipboardPaste,
  Sparkles,
  Hash,
  List,
  Calculator,
  Layers,
  Wrench,
  Trash2,
  Loader2,
  Send,
  Camera,
  Calendar,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import type { AcademicClassCode, TestData, TestMode, ValidationError } from '../types';
import {
  sampleJSONString,
  subjectiveSampleJSONString,
  buildObjectiveAiPrompt,
  buildSubjectiveAiPrompt,
  type ObjectivePromptExam,
  type SubjectivePaperMode,
  type SubjectivePaperPattern,
} from '../utils/sampleData';
import { parseJSON, validateTestJSON } from '../utils/validation';
import { calculateDuration, formatDurationHuman } from '../utils/scoring';
import { ACADEMIC_CLASS_OPTIONS } from '../utils/academicClasses';
import {
  ingestTestData,
  fetchPersonalTestSeriesApi,
  fetchPersonalTestByIdApi,
  deleteTestSeriesApi,
  uploadOfficialTestSeriesApi,
  invalidateOfficialTestSeriesCache,
} from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { ActionButtonLoadingContent } from '../components/ActionWaveLoader';

type InputTab = 'paste' | 'upload';

export default function MyPersonalTestsPage({ portalMode = 'COMPETITIVE' }: { portalMode?: 'COMPETITIVE' | 'ACADEMICS' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAcademics = portalMode === 'ACADEMICS';

  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const isTeacher = user?.role === 'TEACHER';
  const isTeacherOrAdmin = isMasterAdmin || isTeacher;

  // Saved Personal Test Series state
  const [personalTests, setPersonalTests] = useState<any[]>([]);
  const [loadingPersonal, setLoadingPersonal] = useState(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [launchingAction, setLaunchingAction] = useState<{ id: string; mode: TestMode } | null>(null);
  const [startingValidated, setStartingValidated] = useState(false);

  // JSON input
  const [activeTab, setActiveTab] = useState<InputTab>('paste');
  const [jsonText, setJsonText] = useState('');
  const [fileName, setFileName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Validation
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([]);
  const [syntaxError, setSyntaxError] = useState('');
  const [validatedData, setValidatedData] = useState<TestData | null>(null);

  // Mode
  const [mode, setMode] = useState<TestMode>('exam');

  // Copy feedback
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Dual AI Prompt Studio state (Objective GATE/JEE vs School/College Subjective Written)
  const [promptKind, setPromptKind] = useState<'subjective' | 'objective'>(() =>
    isAcademics ? 'subjective' : 'objective'
  );
  const [objectiveExamTarget, setObjectiveExamTarget] = useState<ObjectivePromptExam>(() =>
    user?.targetExam === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : user?.targetExam === 'IIT_JAM'
      ? 'IIT_JAM'
      : user?.targetExam === 'GATE'
      ? 'GATE'
      : 'AUTO'
  );
  const [subjectiveMode, setSubjectiveMode] = useState<SubjectivePaperMode>('EXISTING_PAPER');
  const [subjSubjectClass, setSubjSubjectClass] = useState('');
  const [subjTopics, setSubjTopics] = useState('');
  const [subjTotalMarks, setSubjTotalMarks] = useState('');
  const [subjDuration, setSubjDuration] = useState('');
  const [subjPattern, setSubjPattern] = useState<SubjectivePaperPattern>('WRITTEN_ONLY');
  const [sampleKind, setSampleKind] = useState<'subjective' | 'objective'>(() =>
    isAcademics ? 'subjective' : 'objective'
  );

  // Teacher & Admin Direct Publish state
  const [pubExamCategory, setPubExamCategory] = useState<'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER'>(() =>
    isAcademics ? 'OTHER' : 'GATE'
  );
  const [pubAcademicClass, setPubAcademicClass] = useState<AcademicClassCode>('CLASS_12');
  const [pubGatePaper, setPubGatePaper] = useState<string>('ALL');
  const [pubIsFree, setPubIsFree] = useState<boolean>(isAcademics);
  const [pubRequiresSheet, setPubRequiresSheet] = useState<boolean>(isAcademics);
  const [pubWindowMinutes, setPubWindowMinutes] = useState<number>(10);
  const [pubOpensAt, setPubOpensAt] = useState<string>('');
  const [publishingOfficial, setPublishingOfficial] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishSuccess, setPublishSuccess] = useState<string | null>(null);

  const activePromptText =
    promptKind === 'subjective'
      ? buildSubjectiveAiPrompt({
          mode: subjectiveMode,
          subjectAndClass: subjSubjectClass,
          topics: subjTopics,
          totalMarks: subjTotalMarks,
          durationMinutes: subjDuration,
          pattern: subjPattern,
        })
      : buildObjectiveAiPrompt(objectiveExamTarget);

  const activeSampleJson = sampleKind === 'subjective' ? subjectiveSampleJSONString : sampleJSONString;

  // Load saved personal tests if signed in
  const loadPersonalTests = useCallback(async () => {
    if (!user) {
      setPersonalTests([]);
      return;
    }
    try {
      setLoadingPersonal(true);
      const res = await fetchPersonalTestSeriesApi();
      setPersonalTests(res.tests || []);
    } catch {
      setPersonalTests([]);
    } finally {
      setLoadingPersonal(false);
    }
  }, [user]);

  useEffect(() => {
    loadPersonalTests();
  }, [loadPersonalTests]);

  const handleLaunchPersonalTest = async (testId: string, launchMode: TestMode) => {
    try {
      setLaunchingId(testId);
      setLaunchingAction({ id: testId, mode: launchMode });
      const res = await fetchPersonalTestByIdApi(testId);
      if (res?.test) {
        navigate('/test-instructions', {
          state: { testData: res.test, mode: launchMode, portalMode },
        });
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to load personal test paper.');
    } finally {
      setLaunchingId(null);
      setLaunchingAction(null);
    }
  };

  const handleDeletePersonalTest = async (testId: string, title: string) => {
    if (!window.confirm(`Delete "${title}" from My Personal Tests?`)) return;
    try {
      await deleteTestSeriesApi(testId);
      setPersonalTests((prev) => prev.filter((t) => t.id !== testId));
    } catch (err: any) {
      alert(err?.message || 'Failed to delete personal test.');
    }
  };

  // Validate whenever jsonText changes
  const validate = useCallback((text: string) => {
    if (!text.trim()) {
      setValidationErrors([]);
      setSyntaxError('');
      setValidatedData(null);
      return;
    }

    const parsed = parseJSON(text);
    if (parsed.error) {
      setSyntaxError(parsed.error);
      setValidationErrors([]);
      setValidatedData(null);
      return;
    }

    setSyntaxError('');
    const result = validateTestJSON(parsed.data);
    if (!result.valid) {
      setValidationErrors(result.errors);
      setValidatedData(null);
    } else {
      setValidationErrors([]);
      const vd = result.testData!;
      setValidatedData(vd);
      const hasDesc = vd.questions.some((q) => q.type === 'DESCRIPTIVE');
      const detCat: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' =
        vd.examCategory === 'OTHER' || hasDesc
          ? 'OTHER'
          : vd.examCategory === 'JEE_MAINS'
          ? 'JEE_MAINS'
          : vd.examCategory === 'IIT_JAM'
          ? 'IIT_JAM'
          : vd.examCategory === 'GATE'
          ? 'GATE'
          : isAcademics
          ? 'OTHER'
          : 'GATE';
      setPubExamCategory(detCat);
      setPubRequiresSheet(Boolean(vd.requiresAnswerSheet || hasDesc || detCat === 'OTHER'));
      setPubIsFree(detCat === 'OTHER');
      if (vd.uploadWindowMinutes && vd.uploadWindowMinutes > 0) {
        setPubWindowMinutes(vd.uploadWindowMinutes);
      }
      if (vd.academicClass && ACADEMIC_CLASS_OPTIONS.some((c) => c.code === vd.academicClass)) {
        setPubAcademicClass(vd.academicClass as AcademicClassCode);
      }
      if (vd.gatePaper) {
        setPubGatePaper(vd.gatePaper);
      }
      setPublishError(null);
      setPublishSuccess(null);
    }
  }, [isAcademics]);

  useEffect(() => {
    const timer = setTimeout(() => validate(jsonText), 300);
    return () => clearTimeout(timer);
  }, [jsonText, validate]);

  // File upload handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      setJsonText(text);
    };
    reader.readAsText(file);
  };

  // Copy AI System Prompt
  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(activePromptText);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {}
  };

  // Download sample JSON
  const handleDownload = () => {
    const blob = new Blob([activeSampleJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sampleKind === 'subjective' ? 'school-college-written-sample.json' : 'gate-sample-test.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Teacher / Admin Direct Publish to Official Test Series
  const handleDirectPublishOfficial = async () => {
    if (!validatedData || !isTeacherOrAdmin || publishingOfficial) return;
    setPublishError(null);
    setPublishSuccess(null);
    try {
      setPublishingOfficial(true);
      const qCount = validatedData.questions.length;
      const inferredCategory =
        qCount >= 50 ? 'FULL_MOCK' : qCount >= 15 ? 'SUBJECT_PACK' : 'TOPIC_TEST';
      const opensAtIso = pubOpensAt.trim()
        ? (() => {
            const d = new Date(`${pubOpensAt.trim()}:00+05:30`);
            return Number.isNaN(d.getTime()) ? null : d.toISOString();
          })()
        : null;

      const resolvedDuration =
        Number(validatedData.duration || (validatedData as any).durationMinutes) > 0
          ? Math.round(Number(validatedData.duration || (validatedData as any).durationMinutes))
          : Math.max(15, Math.round(calculateDuration(qCount) / 60));

      const res = await uploadOfficialTestSeriesApi({
        title: validatedData.title,
        description: validatedData.description || '',
        category: inferredCategory,
        examCategory: pubExamCategory,
        gatePaper: pubExamCategory === 'GATE' ? pubGatePaper : null,
        academicClass: pubExamCategory === 'OTHER' ? pubAcademicClass : null,
        subject: validatedData.subject || validatedData.defaultSubject || undefined,
        isFree: pubIsFree,
        requiresAnswerSheet: pubRequiresSheet,
        uploadWindowMinutes: Math.max(1, Math.min(120, Number(pubWindowMinutes) || 10)),
        opensAt: opensAtIso,
        testData: {
          ...validatedData,
          examCategory: pubExamCategory,
          gatePaper: pubExamCategory === 'GATE' ? pubGatePaper : null,
          requiresAnswerSheet: pubRequiresSheet,
          uploadWindowMinutes: Math.max(1, Math.min(120, Number(pubWindowMinutes) || 10)),
          duration: resolvedDuration,
        },
      });
      invalidateOfficialTestSeriesCache();
      const qbNew = res?.qbResult?.newInserted;
      setPublishSuccess(
        qbNew && qbNew > 0
          ? `Published to Official Test Series (${pubExamCategory === 'OTHER' ? 'School & College' : pubExamCategory}) & ${qbNew} new questions synced!`
          : `Published successfully to Official Test Series (${pubExamCategory === 'OTHER' ? 'School & College' : pubExamCategory})!`
      );
    } catch (err: any) {
      setPublishError(err?.message || 'Failed to publish to Official Test Series.');
    } finally {
      setPublishingOfficial(false);
    }
  };

  // Start test (Preview)
  const handleStartTest = () => {
    if (!validatedData || startingValidated) return;

    setStartingValidated(true);
    if (isTeacherOrAdmin) {
      ingestTestData(validatedData).catch(() => {});
    }
    window.setTimeout(() => {
      navigate('/test-instructions', { state: { testData: validatedData, mode, portalMode } });
    }, 60);
  };

  const getQuestionTypeCounts = (data: TestData) => {
    const counts: Record<string, number> = { MCQ: 0, MSQ: 0, NAT: 0, DESCRIPTIVE: 0 };
    data.questions.forEach((q) => {
      counts[q.type] = (counts[q.type] || 0) + 1;
    });
    return counts;
  };

  const getTotalMarks = (data: TestData) =>
    data.questions.reduce((sum, q) => sum + q.marks, 0);

  const visiblePersonalTests = personalTests.filter((t) =>
    isAcademics ? t.examCategory === 'OTHER' : t.examCategory !== 'OTHER'
  );

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 flex flex-col">
      <Navbar portalOverride={portalMode} />

      {/* ═══════════ Compact Studio Header ═══════════ */}
      <section className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white py-4 sm:py-6 px-4 border-b border-indigo-900/50">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 mb-1.5">
              <Layers className="w-3 h-3 text-indigo-300" />
              <span>Faculty &amp; Admin AI Paper Studio</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              {isAcademics ? 'School & College AI Paper Studio' : 'Competitive AI Paper Studio'}
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              1. Copy AI Prompt &rarr; 2. Paste or Upload JSON &rarr; 3. Validate &amp; Publish directly to Official Test Series.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate(isAcademics ? '/academics/test-series' : '/test-series')}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition cursor-pointer"
            >
              View Test Series
            </button>
            {!isAcademics && (
              <button
                type="button"
                onClick={() => navigate('/custom-builder')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Custom Builder</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ═══════════ Step 1: Compact AI Prompt Studio ═══════════ */}
      <section className="w-full max-w-5xl mx-auto px-3 sm:px-4 pt-4 sm:pt-5">
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 border border-slate-700 p-4 sm:p-5 text-white shadow-lg space-y-3.5 min-w-0 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-bold text-sm sm:text-base text-white">
                  Step 1: Copy AI Prompt (PDF / Photo / Syllabus &rarr; JSON)
                </h2>
                <p className="text-[11px] text-slate-400 truncate">
                  Attach paper in ChatGPT / Gemini with this prompt — MCQs become clickable options &amp; written Qs stay Descriptive.
                </p>
              </div>
            </div>
            <button
              onClick={handleCopyPrompt}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition-all cursor-pointer shrink-0 w-full sm:w-auto"
            >
              {copiedPrompt ? (
                <>
                  <CheckCircle className="w-4 h-4 text-emerald-300" />
                  <span>Copied Prompt!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy Selected Prompt</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPromptKind('subjective')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                promptKind === 'subjective'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              ✍️ School &amp; College (Written + MCQ)
            </button>
            <button
              type="button"
              onClick={() => setPromptKind('objective')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                promptKind === 'objective'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              🎯 Competitive (GATE / IIT JAM / JEE)
            </button>
          </div>

          {promptKind === 'subjective' ? (
            <div className="rounded-xl bg-slate-950/90 border border-amber-500/30 p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubjectiveMode('EXISTING_PAPER')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    subjectiveMode === 'EXISTING_PAPER'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  Case 1: I Have Paper PDF / Photo
                </button>
                <button
                  type="button"
                  onClick={() => setSubjectiveMode('NEW_FROM_SYLLABUS')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    subjectiveMode === 'NEW_FROM_SYLLABUS'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  Case 2: Generate from Syllabus
                </button>
              </div>

              {subjectiveMode === 'NEW_FROM_SYLLABUS' && (
                <div className="pt-2 border-t border-slate-800 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={subjSubjectClass}
                      onChange={(e) => setSubjSubjectClass(e.target.value)}
                      placeholder="Class & Subject (e.g. Class 11 Physics)"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <input
                      type="text"
                      value={subjTopics}
                      onChange={(e) => setSubjTopics(e.target.value)}
                      placeholder="Chapters / Topics"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <input
                      type="text"
                      value={subjTotalMarks}
                      onChange={(e) => setSubjTotalMarks(e.target.value)}
                      placeholder="Total Marks (e.g. 50)"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <input
                      type="text"
                      value={subjDuration}
                      onChange={(e) => setSubjDuration(e.target.value)}
                      placeholder="Duration mins (e.g. 90)"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-400">Pattern:</span>
                    {(
                      [
                        { id: 'WRITTEN_ONLY', label: 'Written Only' },
                        { id: 'BOARD_MIX', label: 'Board Mix (MCQ + Written)' },
                        { id: 'COLLEGE_LONG', label: 'College (5M/10M)' },
                      ] as const
                    ).map((pat) => (
                      <button
                        key={pat.id}
                        type="button"
                        onClick={() => setSubjPattern(pat.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          subjPattern === pat.id
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {pat.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'GATE' as const, label: '🎓 GATE (65 Qs / 100M)' },
                { id: 'IIT_JAM' as const, label: '🔬 IIT JAM (60 Qs / 100M)' },
                { id: 'JEE_MAINS' as const, label: '⚛️ JEE Mains (75 Qs / 300M)' },
                { id: 'AUTO' as const, label: '✨ Auto-Detect' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setObjectiveExamTarget(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    objectiveExamTarget === opt.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative rounded-xl bg-slate-950 border border-slate-800 p-3 text-[11px] font-mono text-emerald-300 leading-relaxed overflow-x-auto max-h-40 overflow-y-auto select-all">
            <pre className="whitespace-pre-wrap">{activePromptText}</pre>
          </div>
        </div>
      </section>

      {/* ═══════════ Step 2: JSON Loader, Validator & Direct Publish ═══════════ */}
      <section id="loader" className="max-w-5xl mx-auto px-3 sm:px-4 py-5 w-full space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Step 2: Paste or Upload Test JSON
            </h2>
            <p className="text-xs text-slate-500">
              Validated in real time — publish directly or preview in Exam/Practice mode.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSampleKind('subjective');
                setJsonText(subjectiveSampleJSONString);
                setActiveTab('paste');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-bold transition cursor-pointer"
            >
              Load Written Sample
            </button>
            <button
              type="button"
              onClick={() => {
                setSampleKind('objective');
                setJsonText(sampleJSONString);
                setActiveTab('paste');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-bold transition cursor-pointer"
            >
              Load GATE Sample
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1"
              title="Download Sample JSON"
            >
              <Download className="w-3 h-3" />
              <span>Sample .json</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden w-full max-w-full min-w-0">
          <div className="flex border-b border-slate-100">
            <button
              onClick={() => setActiveTab('paste')}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'paste'
                  ? 'text-indigo-700 border-b-2 border-indigo-600 bg-indigo-50/40'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ClipboardPaste className="w-4 h-4" />
              Paste JSON
            </button>
            <button
              onClick={() => setActiveTab('upload')}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'upload'
                  ? 'text-indigo-700 border-b-2 border-indigo-600 bg-indigo-50/40'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Upload className="w-4 h-4" />
              Upload File
            </button>
          </div>

          <div className="p-3.5 sm:p-6 min-w-0">
            {activeTab === 'paste' ? (
              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder={'{\n  "title": "My GATE Test",\n  "questions": [ ... ]\n}'}
                className="w-full h-56 font-mono text-sm bg-slate-50 border border-slate-200 rounded-xl p-4 resize-y focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 transition-shadow placeholder:text-slate-400"
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-56 bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl">
                <Upload className="w-8 h-8 text-slate-400 mb-2" />
                <p className="text-sm text-slate-500 mb-3">
                  {fileName ? (
                    <>
                      Loaded: <span className="font-medium text-slate-700">{fileName}</span>
                    </>
                  ) : (
                    'Select a .json file'
                  )}
                </p>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Choose File
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            )}

            {syntaxError && (
              <div className="mt-4 flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{syntaxError}</span>
              </div>
            )}

            {validationErrors.length > 0 && (
              <div className="mt-4 bg-red-50 border border-red-200 rounded-xl p-4 text-sm">
                <div className="flex items-center gap-2 text-red-700 font-semibold mb-2">
                  <AlertCircle className="w-5 h-5" />
                  Validation Errors ({validationErrors.length})
                </div>
                <ul className="space-y-1 text-red-600 list-disc list-inside">
                  {validationErrors.map((err, i) => (
                    <li key={i}>{err.message}</li>
                  ))}
                </ul>
              </div>
            )}

            {validatedData && (
              <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl p-3 sm:p-4 text-sm w-full max-w-full min-w-0 overflow-hidden">
                <div className="flex items-center gap-2 text-emerald-700 font-semibold mb-3">
                  <CheckCircle className="w-5 h-5 shrink-0" />
                  <span>Valid — Ready to Start</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 min-w-0">
                  <SummaryCard
                    icon={<BookOpen className="w-4 h-4" />}
                    label="Test Title"
                    value={validatedData.title}
                  />
                  {validatedData.subject && (
                    <SummaryCard
                      icon={<BookOpen className="w-4 h-4" />}
                      label="Subject"
                      value={validatedData.subject}
                    />
                  )}
                  {validatedData.topic && (
                    <SummaryCard
                      icon={<List className="w-4 h-4" />}
                      label="Topic"
                      value={validatedData.topic}
                    />
                  )}
                  <SummaryCard
                    icon={<Hash className="w-4 h-4" />}
                    label="Total Questions"
                    value={String(validatedData.questions.length)}
                  />
                  <SummaryCard
                    icon={<Calculator className="w-4 h-4" />}
                    label="Total Marks"
                    value={String(getTotalMarks(validatedData))}
                  />
                  {(['MCQ', 'MSQ', 'NAT', 'DESCRIPTIVE'] as const).map((type) => {
                    const count = getQuestionTypeCounts(validatedData)[type];
                    if (count === 0) return null;
                    return (
                      <SummaryCard
                        key={type}
                        icon={<List className="w-4 h-4" />}
                        label={type}
                        value={`${count} question${count > 1 ? 's' : ''}`}
                      />
                    );
                  })}
                  {(validatedData.requiresAnswerSheet || getQuestionTypeCounts(validatedData).DESCRIPTIVE > 0) && (
                    <SummaryCard
                      icon={<Camera className="w-4 h-4" />}
                      label="Answer Sheet Upload"
                      value={`Enabled (${validatedData.uploadWindowMinutes || 10}m window)`}
                    />
                  )}
                  <SummaryCard
                    icon={<Clock className="w-4 h-4" />}
                    label="Duration"
                    value={formatDurationHuman(
                      Number(validatedData.duration || (validatedData as any).durationMinutes) > 0
                        ? Math.round(Number(validatedData.duration || (validatedData as any).durationMinutes) * 60)
                        : calculateDuration(validatedData.questions.length)
                    )}
                  />
                </div>
              </div>
            )}

            {validatedData && isTeacherOrAdmin && (
              <div className="mt-5 rounded-2xl border-2 border-indigo-200 bg-indigo-50/50 p-3.5 sm:p-5 space-y-4 w-full max-w-full min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                      <Send className="w-4 h-4 text-indigo-600" />
                      <span>Teacher &amp; Admin: Publish Directly to Official Test Series</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Students in the selected track/class will see this official test without needing to re-upload the JSON file.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Exam Portal</label>
                    <select
                      value={pubExamCategory}
                      onChange={(e) => {
                        const val = e.target.value as 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER';
                        setPubExamCategory(val);
                        if (val === 'OTHER') {
                          setPubIsFree(true);
                          setPubRequiresSheet(true);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-semibold text-slate-800"
                    >
                      <option value="OTHER">School &amp; College (OTHER)</option>
                      <option value="GATE">GATE Examination</option>
                      <option value="JEE_MAINS">JEE Mains</option>
                      <option value="IIT_JAM">IIT JAM</option>
                    </select>
                  </div>

                  {pubExamCategory === 'OTHER' ? (
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Target Class / Batch</label>
                      <select
                        value={pubAcademicClass}
                        onChange={(e) => setPubAcademicClass(e.target.value as AcademicClassCode)}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 font-semibold text-slate-800"
                      >
                        {ACADEMIC_CLASS_OPTIONS.map((cls) => (
                          <option key={cls.code} value={cls.code}>
                            {cls.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : pubExamCategory === 'GATE' ? (
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">GATE Branch</label>
                      <select
                        value={pubGatePaper}
                        onChange={(e) => setPubGatePaper(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-semibold text-slate-800"
                      >
                        <option value="ALL">All Branches</option>
                        <option value="ENG_MATH">Common Engg. Math</option>
                        <option value="DA">GATE DA</option>
                        <option value="AE">GATE AE</option>
                        <option value="CE">GATE CE</option>
                      </select>
                    </div>
                  ) : null}

                  <div>
                    <label className="font-bold text-slate-700 block mb-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>Schedule Unlock (IST, Optional)</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={pubOpensAt}
                      onChange={(e) => setPubOpensAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-medium text-slate-800"
                    />
                  </div>

                  <div className="flex flex-col justify-end gap-2">
                    <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pubRequiresSheet}
                        onChange={(e) => setPubRequiresSheet(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Require Photo Answer Sheet ({pubWindowMinutes}m)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pubIsFree}
                        onChange={(e) => setPubIsFree(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Free for All Students</span>
                    </label>
                  </div>
                </div>

                {publishError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {publishError}
                  </div>
                )}

                {publishSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
                    <span>{publishSuccess}</span>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(pubExamCategory === 'OTHER' ? '/academics/test-series' : '/test-series')
                      }
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer"
                    >
                      Open Test Series →
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={publishingOfficial}
                  onClick={() => void handleDirectPublishOfficial()}
                  className="relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black shadow-sm transition cursor-pointer disabled:opacity-60"
                >
                  {publishingOfficial ? (
                    <ActionButtonLoadingContent tone="indigo" label="Publishing..." size="xs" />
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Publish to Official Test Series</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Compact Preview Action Bar */}
            {validatedData && (
              <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setMode('exam')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      mode === 'exam' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Exam Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('practice')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      mode === 'practice' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Practice Mode
                  </button>
                </div>

                <button
                  disabled={!validatedData || startingValidated}
                  onClick={handleStartTest}
                  className="relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-sm transition cursor-pointer disabled:opacity-60"
                >
                  {startingValidated ? (
                    <ActionButtonLoadingContent tone="indigo" label="Opening..." size="xs" />
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Preview Test ({mode === 'exam' ? 'Exam' : 'Practice'})</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ═══════════ Saved Drafts (Shown only if any exist) ═══════════ */}
      {user && (loadingPersonal || visiblePersonalTests.length > 0) && (
        <section className="w-full max-w-5xl mx-auto px-3 sm:px-4 pb-8">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-800 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-indigo-600" />
              <span>Saved Draft Papers ({visiblePersonalTests.length})</span>
            </h3>
          </div>
          {loadingPersonal ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-center gap-2 text-slate-500 text-xs">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Loading saved drafts...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {visiblePersonalTests.map((t) => (
                <div
                  key={t.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:shadow-md transition flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold border bg-indigo-50 text-indigo-700 border-indigo-200">
                        {t.examCategory === 'JEE_MAINS' ? 'JEE Mains' : t.examCategory === 'IIT_JAM' ? 'IIT JAM' : t.examCategory === 'OTHER' ? 'Boards / College' : 'GATE'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeletePersonalTest(t.id, t.title)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded-lg transition cursor-pointer"
                        title="Delete Draft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <h4 className="font-bold text-xs sm:text-sm text-slate-900 line-clamp-2">{t.title}</h4>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
                      <span>{t.totalQuestions} Qs</span>
                      <span>· {t.totalMarks} Marks</span>
                      <span>· {t.durationMinutes}m</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={launchingId === t.id}
                      onClick={() => handleLaunchPersonalTest(t.id, 'exam')}
                      className="flex-1 py-1.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 disabled:opacity-70"
                    >
                      {launchingAction?.id === t.id && launchingAction?.mode === 'exam' ? (
                        <ActionButtonLoadingContent tone="indigo" label="Loading..." size="xs" />
                      ) : (
                        <>
                          <Play className="w-3 h-3 fill-current" />
                          <span>Preview Exam</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={launchingId === t.id}
                      onClick={() => handleLaunchPersonalTest(t.id, 'practice')}
                      className="py-1.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      Practice
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3 bg-white rounded-lg px-3 py-2 border border-emerald-100 w-full min-w-0 max-w-full overflow-hidden">
      <div className="text-emerald-600 shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] uppercase tracking-wider text-emerald-500 font-semibold truncate">
          {label}
        </div>
        <div className="text-slate-800 font-medium text-xs sm:text-sm truncate">{value}</div>
      </div>
    </div>
  );
}
