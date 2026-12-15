import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload,
  Copy,
  Download,
  Play,
  FileJson,
  Clock,
  CheckCircle,
  AlertCircle,
  BookOpen,
  GraduationCap,
  ClipboardPaste,
  Sparkles,
  Shield,
  Timer,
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
import { hasExamPassAccess } from '../utils/passAccess';
import {
  sampleTestData,
  sampleJSONString,
  subjectiveSampleTestData,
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

const PaymentModal = lazy(() =>
  import('../components/PaymentModal').then((m) => ({ default: m.PaymentModal }))
);

type InputTab = 'paste' | 'upload';

export default function MyPersonalTestsPage({ portalMode = 'COMPETITIVE' }: { portalMode?: 'COMPETITIVE' | 'ACADEMICS' }) {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const isAcademics = portalMode === 'ACADEMICS';

  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const isTeacher = user?.role === 'TEACHER';
  const isTeacherOrAdmin = isMasterAdmin || isTeacher;

  const [showPaymentModal, setShowPaymentModal] = useState(false);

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
  const [copied, setCopied] = useState(false);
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

  const activeSampleData = sampleKind === 'subjective' ? subjectiveSampleTestData : sampleTestData;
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

  // Copy sample JSON
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSampleJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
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

  // Try sample test
  const handleTrySample = () => {
    navigate('/test-instructions', {
      state: {
        testData: activeSampleData,
        mode,
        portalMode: activeSampleData.examCategory === 'OTHER' ? 'ACADEMICS' : portalMode,
      },
    });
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

  // Start test
  const handleStartTest = () => {
    if (!validatedData || startingValidated) return;

    // Freemium Gatekeeper: full mock tests (> 15 questions) require active pass
    if (validatedData.questions.length > 15 && validatedData.examCategory !== 'OTHER' && !hasExamPassAccess(user, validatedData.examCategory) && !isTeacherOrAdmin) {
      setShowPaymentModal(true);
      return;
    }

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

  const hasErrors = syntaxError || validationErrors.length > 0;

  const visiblePersonalTests = personalTests.filter((t) =>
    isAcademics ? t.examCategory === 'OTHER' : t.examCategory !== 'OTHER'
  );

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-gradient-to-b from-slate-50 to-slate-100 flex flex-col">
      <Navbar portalOverride={portalMode} />

      {/* ═══════════ Header Banner ═══════════ */}
      <section className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white py-10 sm:py-14 px-4 border-b border-indigo-900/50">
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2.5 text-center md:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
              <Layers className="w-3.5 h-3.5 text-indigo-300" />
              <span>
                {isTeacherOrAdmin
                  ? 'Faculty & Admin AI Paper Studio'
                  : isAcademics
                  ? 'Academic Practice Workspace'
                  : 'Private Practice Workspace'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
              {isTeacherOrAdmin
                ? 'My Tests & Faculty AI Studio'
                : isAcademics
                ? 'My Academic Tests'
                : 'My Personal Tests'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
              {isTeacherOrAdmin
                ? 'Convert Competitive or School/College written papers using AI prompts, preview in Exam mode, and publish straight to Official Test Series.'
                : isAcademics
                ? 'Run your custom Board or B.Tech JSON papers privately in Exam or Practice mode.'
                : 'Practice your saved Custom Builder test series or generate and run your own AI-powered JSON papers privately in CBT Exam or Practice mode.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
            {!isAcademics && (
              <button
                type="button"
                onClick={() => navigate('/custom-builder')}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-md transition flex items-center gap-2 cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                <span>Open Custom Builder</span>
              </button>
            )}
            <a
              href="#loader"
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-bold transition flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>Load JSON Test</span>
            </a>
          </div>
        </div>
      </section>

      {/* ═══════════ Saved Personal Test Series Section ═══════════ */}
      <section className="w-full max-w-5xl mx-auto px-4 pt-10 pb-4">
        <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-800 flex items-center gap-2">
              <Layers className="w-5 h-5 text-indigo-600" />
              <span>Saved Personal Test Series</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Custom papers you created and saved from the Custom Test Builder.
            </p>
          </div>
        </div>

        {!user ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs sm:text-sm text-slate-500">
            Sign in with Google to view your saved Personal Test Series, or scroll down to run a JSON test right away.
          </div>
        ) : loadingPersonal ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading your personal tests...</span>
          </div>
        ) : visiblePersonalTests.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center space-y-3">
            <p className="text-xs sm:text-sm text-slate-500">
              {isAcademics
                ? 'No saved academic papers yet. Load a Board or B.Tech JSON test below to practice anytime.'
                : "You haven\u2019t saved any personal test series yet. Build one in Custom Builder or load a JSON test below."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visiblePersonalTests.map((t) => (
              <div
                key={t.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      t.examCategory === 'JEE_MAINS'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : t.examCategory === 'OTHER'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}>
                      {t.examCategory === 'JEE_MAINS' ? 'JEE Mains' : t.examCategory === 'IIT_JAM' ? 'IIT JAM' : t.examCategory === 'OTHER' ? 'Other / Board' : 'GATE'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeletePersonalTest(t.id, t.title)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded-lg transition cursor-pointer"
                      title="Delete Personal Test"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 line-clamp-2">{t.title}</h3>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium">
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
                    className={`relative overflow-hidden flex-1 py-2 px-3 rounded-xl text-white text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-70 ${
                      launchingAction?.id === t.id && launchingAction?.mode === 'exam'
                        ? 'bg-slate-900 cursor-wait scale-[0.98]'
                        : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    {launchingAction?.id === t.id && launchingAction?.mode === 'exam' ? (
                      <ActionButtonLoadingContent tone="indigo" label="Loading Exam..." size="xs" />
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start Exam</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={launchingId === t.id}
                    onClick={() => handleLaunchPersonalTest(t.id, 'practice')}
                    className={`relative overflow-hidden py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-70 ${
                      launchingAction?.id === t.id && launchingAction?.mode === 'practice'
                        ? 'bg-slate-800 text-white cursor-wait scale-[0.98]'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {launchingAction?.id === t.id && launchingAction?.mode === 'practice' ? (
                      <ActionButtonLoadingContent tone="indigo" label="Opening..." size="xs" />
                    ) : (
                      <span>Practice</span>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ═══════════ How It Works & JSON Format Guide ═══════════ */}
      <section className="w-full max-w-5xl mx-auto px-4 py-12 sm:py-16 overflow-hidden">
        <div className="w-full max-w-xl mx-auto text-center mb-8 sm:mb-12">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-800 tracking-tight">How It Works</h2>
          <p className="mt-2 text-slate-500 text-xs sm:text-sm md:text-base leading-relaxed px-2 break-words">
            Prepare your questions in a simple JSON format, load it here, and start
            practising — it&rsquo;s that easy.
          </p>
        </div>

        {/* Step cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 mb-10 sm:mb-12">
          {[
            {
              icon: <FileJson className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-600" />,
              title: '1. Write JSON',
              desc: 'Create a JSON file with your test title and an array of questions.',
            },
            {
              icon: <Upload className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-600" />,
              title: '2. Load & Validate',
              desc: 'Paste or upload the file. We validate every field in real time.',
            },
            {
              icon: <Play className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-600" />,
              title: '3. Take the Test',
              desc: 'Choose Exam or Practice mode and start. Results & analytics appear instantly.',
            },
          ].map((step) => (
            <div
              key={step.title}
              className="bg-white rounded-2xl p-5 sm:p-6 shadow-xs border border-slate-200/80 hover:shadow-md transition-shadow"
            >
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-indigo-50 flex items-center justify-center mb-3 sm:mb-4">
                {step.icon}
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-800">{step.title}</h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-500 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>

        {/* JSON format guide */}
        <div className="w-full bg-white rounded-2xl shadow-xs border border-slate-200/80 p-4 sm:p-6 md:p-8 overflow-hidden">
          <h3 className="flex items-center gap-2 text-lg sm:text-xl font-bold text-slate-800 mb-3 sm:mb-4">
            <BookOpen className="w-5 h-5 text-indigo-600 shrink-0" />
            JSON Format Guide
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 mb-4 leading-relaxed break-words">
            Each question object in the <code className="bg-slate-100 px-1.5 py-0.5 rounded text-indigo-700 text-xs font-mono break-all">questions</code> array
            supports the following fields:
          </p>

          <div className="w-full overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-[520px] w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 text-left text-slate-600">
                  <th className="px-3.5 py-2.5 font-semibold">Field</th>
                  <th className="px-3.5 py-2.5 font-semibold">Type</th>
                  <th className="px-3.5 py-2.5 font-semibold">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">title</td>
                  <td className="px-3.5 py-2.5">string</td>
                  <td className="px-3.5 py-2.5">Test title (e.g. "GATE CS Practice Set 1" or "JEE Mains Full Mock 1")</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">defaultSubject</td>
                  <td className="px-3.5 py-2.5">string (optional)</td>
                  <td className="px-3.5 py-2.5">Test-level default subject applied if question lacks one</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">defaultTopic</td>
                  <td className="px-3.5 py-2.5">string (optional)</td>
                  <td className="px-3.5 py-2.5">Test-level default topic applied if question lacks one</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">id</td>
                  <td className="px-3.5 py-2.5">number</td>
                  <td className="px-3.5 py-2.5">Unique question identifier</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">type</td>
                  <td className="px-3.5 py-2.5">"MCQ" | "MSQ" | "NAT" | "DESCRIPTIVE"</td>
                  <td className="px-3.5 py-2.5">
                    <strong>MCQ</strong> = single-correct, <strong>MSQ</strong> = multi-select, <strong>NAT</strong> = numerical, <strong>DESCRIPTIVE</strong> = written/long answer (Main PDF upload)
                  </td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">marks</td>
                  <td className="px-3.5 py-2.5">1 – 100 (dynamic)</td>
                  <td className="px-3.5 py-2.5">1 | 2 (GATE), 4 (JEE), or any Board/College weightage (2, 3, 5, 8, 10 marks)</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">subject</td>
                  <td className="px-3.5 py-2.5">string (optional)</td>
                  <td className="px-3.5 py-2.5">Subject name (e.g. "Physics", "Data Structures")</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">topic</td>
                  <td className="px-3.5 py-2.5">string (optional)</td>
                  <td className="px-3.5 py-2.5">Topic name (e.g. "Current Electricity", "Stacks &amp; Queues")</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">question</td>
                  <td className="px-3.5 py-2.5">string</td>
                  <td className="px-3.5 py-2.5">The question text (supports sub-parts (a)(b) and Choice 1 — OR — Choice 2)</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">options</td>
                  <td className="px-3.5 py-2.5">string[]</td>
                  <td className="px-3.5 py-2.5">Required for MCQ &amp; MSQ (min 2 items). Omit for NAT &amp; DESCRIPTIVE.</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">answer</td>
                  <td className="px-3.5 py-2.5">number | number[] | &#123;min, max&#125; | string</td>
                  <td className="px-3.5 py-2.5">
                    MCQ → 0-based index; MSQ → array; NAT → number/range; DESCRIPTIVE → 1-line summary (optional)
                  </td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">requiresAnswerSheet</td>
                  <td className="px-3.5 py-2.5">boolean (root-level)</td>
                  <td className="px-3.5 py-2.5">Set <code className="bg-slate-100 px-1 rounded">true</code> for School/College written tests so students upload their Main Answer Sheet PDF after Submit</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">solution</td>
                  <td className="px-3.5 py-2.5">string</td>
                  <td className="px-3.5 py-2.5">Explanation shown after the test (supports KaTeX $math$ and code blocks)</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">imageUrl</td>
                  <td className="px-3.5 py-2.5">string (optional)</td>
                  <td className="px-3.5 py-2.5">Question diagram image URL (CDN, GitHub, or local asset) with click-to-zoom Lightbox</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">solutionImageUrl</td>
                  <td className="px-3.5 py-2.5">string (optional)</td>
                  <td className="px-3.5 py-2.5">Detailed solution figure image URL with click-to-zoom Lightbox</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-mono text-indigo-700 text-xs font-bold">section</td>
                  <td className="px-3.5 py-2.5">"GA" | "SUBJECT"</td>
                  <td className="px-3.5 py-2.5">Optional section tag for official GATE / JEE Mains sectional switching</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* GATE marking rules summary */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-xs sm:text-sm">
            <div className="rounded-xl bg-indigo-50/60 p-3.5 sm:p-4 border border-indigo-100">
              <h4 className="font-bold text-indigo-700 flex items-center gap-1.5 mb-1 text-xs sm:text-sm">
                <Shield className="w-4 h-4 shrink-0" /> Marking Scheme
              </h4>
              <ul className="space-y-0.5 text-slate-600 list-disc list-inside text-xs sm:text-sm">
                <li>MCQ wrong → −⅓ (1-mark) / −⅔ (2-mark)</li>
                <li>MSQ &amp; NAT → no negative marking</li>
              </ul>
            </div>
            <div className="rounded-xl bg-blue-50/60 p-3.5 sm:p-4 border border-blue-100">
              <h4 className="font-bold text-blue-700 flex items-center gap-1.5 mb-1 text-xs sm:text-sm">
                <Timer className="w-4 h-4 shrink-0" /> Auto Timer
              </h4>
              <p className="text-slate-600 text-xs sm:text-sm break-words">
                Duration is auto-calculated: <code className="bg-white px-1 py-0.5 rounded text-[11px] font-mono break-all inline">questions × (180 min / 65)</code> ≈ 2.77 min per question.
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/60 p-3.5 sm:p-4 border border-emerald-100">
              <h4 className="font-bold text-emerald-700 flex items-center gap-1.5 mb-1 text-xs sm:text-sm">
                <Sparkles className="w-4 h-4 shrink-0" /> MSQ Scoring
              </h4>
              <p className="text-slate-600 text-xs sm:text-sm">
                Full marks only on exact match. Partial answers score 0 (no penalty).
              </p>
            </div>
          </div>

          {/* Master AI Prompting Studio (Dual Prompt: Competitive Objective vs School/College Subjective) */}
          <div className="mt-8 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 border border-slate-700 p-4 sm:p-7 text-white shadow-xl space-y-5 min-w-0 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-base sm:text-lg text-white">
                    Master AI Prompt for Converting Papers to JSON
                  </h4>
                  <p className="text-xs text-slate-400">
                    Choose between Objective Competitive (GATE / IIT JAM / JEE Mains) or School &amp; College Written Exams (Main PDF Upload)
                  </p>
                </div>
              </div>
              <button
                onClick={handleCopyPrompt}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs sm:text-sm font-bold shadow-lg shadow-indigo-600/30 transition-all cursor-pointer shrink-0 w-full sm:w-auto"
              >
                {copiedPrompt ? (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-300" />
                    <span>Copied Selected Prompt!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Selected AI Prompt</span>
                  </>
                )}
              </button>
            </div>

            {/* 2-Tab Exam Pattern Switcher */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPromptKind('subjective')}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold text-left transition cursor-pointer ${
                  promptKind === 'subjective'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
                }`}
              >
                ✍️ School &amp; College Written Exam (Long/Short + Main PDF)
              </button>
              <button
                type="button"
                onClick={() => setPromptKind('objective')}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold text-left transition cursor-pointer ${
                  promptKind === 'objective'
                    ? 'bg-indigo-600 text-white shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
                }`}
              >
                🎯 Competitive Objective (GATE / IIT JAM / JEE — MCQ, MSQ, NAT)
              </button>
            </div>

            {promptKind === 'subjective' ? (
              <div className="space-y-4">
                {/* Explicit Teacher Instructions: Case 1 vs Case 2 */}
                <div className="rounded-xl bg-slate-950/90 border border-amber-500/40 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-amber-300 uppercase tracking-wider text-[11px]">
                      Teacher Instructions — What Details Do You Need?
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSubjectiveMode('EXISTING_PAPER')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          subjectiveMode === 'EXISTING_PAPER'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        Case 1: I Have a Paper PDF / Photo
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
                        Case 2: Create New Paper from Syllabus / Topics
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] leading-relaxed">
                    <div className={`p-3 rounded-lg border ${subjectiveMode === 'EXISTING_PAPER' ? 'bg-emerald-950/40 border-emerald-600/60' : 'bg-slate-900/60 border-slate-800'}`}>
                      <p className="font-bold text-emerald-300 mb-1">
                        Case 1: Existing Question Paper (No Extra Typing!)
                      </p>
                      <p className="text-slate-300">
                        Already have a PDF, photo, or Word paper? Just copy this prompt and attach the paper in ChatGPT / Gemini. AI automatically reads sections, marks per question (2M/3M/5M/10M), sub-parts (a)(b), OR choices, and time duration.
                      </p>
                    </div>
                    <div className={`p-3 rounded-lg border ${subjectiveMode === 'NEW_FROM_SYLLABUS' ? 'bg-amber-950/40 border-amber-500/60' : 'bg-slate-900/60 border-slate-800'}`}>
                      <p className="font-bold text-amber-300 mb-1">
                        Case 2: Creating a Fresh Paper from Syllabus / Chapters
                      </p>
                      <p className="text-slate-300">
                        Don&apos;t have a ready PDF? Switch to <strong>Case 2</strong> and enter your Class &amp; Subject, Chapters, Total Marks, Time, and Question Style below — the prompt automatically updates so AI generates the exact paper format you want.
                      </p>
                    </div>
                  </div>

                  {subjectiveMode === 'NEW_FROM_SYLLABUS' && (
                    <div className="pt-2 border-t border-slate-800 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <input
                          type="text"
                          value={subjSubjectClass}
                          onChange={(e) => setSubjSubjectClass(e.target.value)}
                          placeholder="Class & Subject (e.g. Class 12 Physics)"
                          className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                        <input
                          type="text"
                          value={subjTopics}
                          onChange={(e) => setSubjTopics(e.target.value)}
                          placeholder="Chapters / Topics (e.g. Current Electricity)"
                          className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                        <input
                          type="text"
                          value={subjTotalMarks}
                          onChange={(e) => setSubjTotalMarks(e.target.value)}
                          placeholder="Total Marks (e.g. 50)"
                          className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                        <input
                          type="text"
                          value={subjDuration}
                          onChange={(e) => setSubjDuration(e.target.value)}
                          placeholder="Duration mins (e.g. 120)"
                          className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-400">Pattern Preset:</span>
                        {(
                          [
                            { id: 'WRITTEN_ONLY', label: 'Pure Long/Short Written Only (No MCQs)' },
                            { id: 'BOARD_MIX', label: 'Board Mix (~20% 1M + 80% Written)' },
                            { id: 'COLLEGE_LONG', label: 'College Semester (5M & 10M Long)' },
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

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-slate-950/80 border border-amber-700/60">
                    <span className="font-bold text-amber-300 block mb-1">1. DESCRIPTIVE</span>
                    <span className="text-slate-300">Long / Short / Numerical</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950/80 border border-emerald-700/60">
                    <span className="font-bold text-emerald-300 block mb-1">2. Photo Upload</span>
                    <span className="text-slate-300">requiresAnswerSheet: true</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                    <span className="font-bold text-indigo-300 block mb-1">3. (a)(b) &amp; OR</span>
                    <span className="text-slate-300">Grouped under 1 Q-id</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                    <span className="font-bold text-indigo-300 block mb-1">4. Marking Key</span>
                    <span className="text-slate-300">Stepwise marks in solution</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-slate-950/90 border border-indigo-500/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-indigo-300 uppercase tracking-wider text-[11px]">
                      Select Exam Pattern (Strict — Never Mixes Patterns)
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {objectiveExamTarget === 'GATE'
                        ? '65 Qs • 100 Marks • GA + Core'
                        : objectiveExamTarget === 'IIT_JAM'
                        ? '60 Qs • 100 Marks • 30 MCQ + 10 MSQ + 20 NAT'
                        : objectiveExamTarget === 'JEE_MAINS'
                        ? '75 Qs • 300 Marks • +4/-1 PCM'
                        : 'Auto-detects exam & locks to its official blueprint'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'GATE' as const, label: '🎓 GATE (65 Qs / 100M)' },
                      { id: 'IIT_JAM' as const, label: '🔬 IIT JAM (60 Qs / 100M)' },
                      { id: 'JEE_MAINS' as const, label: '⚛️ JEE Mains (75 Qs / 300M)' },
                      { id: 'AUTO' as const, label: '✨ Auto-Detect Exam' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setObjectiveExamTarget(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          objectiveExamTarget === opt.id
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-[11px]">
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-indigo-300 block mb-1">1. MCQ</span>
                  <span className="text-slate-400">answer: <code className="text-emerald-400 font-mono">0..3</code> (0-idx)</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-indigo-300 block mb-1">2. MSQ</span>
                  <span className="text-slate-400">answer: <code className="text-emerald-400 font-mono">[0, 2]</code></span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-indigo-300 block mb-1">3. NAT</span>
                  <span className="text-slate-400">answer: <code className="text-emerald-400 font-mono">10</code> / range</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-amber-900/60 bg-amber-950/20">
                  <span className="font-bold text-amber-300 block mb-1">4. Solutions</span>
                  <span className="text-amber-200 font-semibold">Strictly Required</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-emerald-900/60 bg-emerald-950/20">
                  <span className="font-bold text-emerald-300 block mb-1">5. Download</span>
                  <span className="text-emerald-200 font-semibold">.json File Output</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-indigo-300 block mb-1">6. LaTeX</span>
                  <span className="text-slate-400"><code className="text-emerald-400 font-mono">$...$</code> math</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-indigo-300 block mb-1">7. Tables</span>
                  <span className="text-slate-400">Markdown tables</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-indigo-300 block mb-1">8. Fill Blank</span>
                  <span className="text-slate-400">Six <code className="text-emerald-400 font-mono">______</code></span>
                </div>
                </div>
              </div>
            )}

            <div className="relative rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-xs font-mono text-emerald-300 leading-relaxed overflow-x-auto max-h-56 overflow-y-auto select-all">
              <pre className="whitespace-pre-wrap">{activePromptText}</pre>
            </div>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span>✦</span> <strong>Pro-Tip:</strong> {promptKind === 'subjective'
                ? 'In ChatGPT / Gemini, attach your School or College question paper PDF/photo (Case 1) OR enter syllabus specs above (Case 2) and ask for the downloadable .json file.'
                : 'Attach your PDF or photo of questions in ChatGPT / Claude alongside this prompt to receive instant, validated JSON with all matrices, equations, and tables properly structured.'}
            </p>
          </div>
        </div>
      </section>

      {/* ═══════════ Interactive Example JSON ═══════════ */}
      <section className="bg-slate-800 text-white w-full overflow-hidden">
        <div className="max-w-5xl mx-auto px-4 py-12 sm:py-16">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold mb-1">Example JSON</h2>
              <p className="text-slate-400 text-xs sm:text-sm">
                Switch between School/College Written Sample and GATE Objective Sample, or load one below.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSampleKind('subjective')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  sampleKind === 'subjective'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                }`}
              >
                School &amp; College Written Sample
              </button>
              <button
                type="button"
                onClick={() => setSampleKind('objective')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  sampleKind === 'objective'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                }`}
              >
                GATE Objective Sample
              </button>
            </div>
          </div>

          <div className="relative rounded-xl bg-slate-900/80 border border-slate-700 overflow-hidden w-full max-w-full">
            <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 border-b border-slate-700 text-xs text-slate-400">
              <FileJson className="w-4 h-4" />
              {sampleKind === 'subjective' ? 'school-college-written-sample.json' : 'gate-sample-test.json'}
            </div>
            <pre className="w-full max-w-full overflow-x-auto p-3 sm:p-4 text-xs sm:text-sm leading-relaxed max-h-96 overflow-y-auto">
              <code className="text-emerald-300">{activeSampleJson}</code>
            </pre>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-medium transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <CheckCircle className="w-4 h-4 text-emerald-400" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy Example JSON
                </>
              )}
            </button>
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-medium transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Download Example JSON
            </button>
            <button
              onClick={handleTrySample}
              className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Try Sample Test
            </button>
          </div>
        </div>
      </section>

      {/* ═══════════ JSON Loader & Validator ═══════════ */}
      <section id="loader" className="max-w-5xl mx-auto px-4 py-16 w-full">
        <div className="text-center mb-10">
          <h2 className="text-3xl font-bold text-slate-800">Load Your Test</h2>
          <p className="mt-2 text-slate-500 max-w-lg mx-auto">
            Paste JSON or upload a <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs font-mono">.json</code> file.
            We validate it in real time.
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden w-full max-w-full min-w-0">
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
          </div>
        </div>
      </section>

      {/* ═══════════ Mode Selection ═══════════ */}
      <section className="max-w-5xl mx-auto px-4 pb-8 w-full">
        <h2 className="text-2xl font-bold text-slate-800 text-center mb-6">Select Mode</h2>

        <div className="grid sm:grid-cols-2 gap-4 max-w-2xl mx-auto">
          <ModeCard
            active={mode === 'exam'}
            onClick={() => setMode('exam')}
            icon={<GraduationCap className="w-6 h-6" />}
            title="Exam Mode"
            description="Official CBT exam experience with timer, navigation panel, official marking blueprints, and instant performance analysis."
            badge="Default"
          />
          <ModeCard
            active={mode === 'practice'}
            onClick={() => setMode('practice')}
            icon={<BookOpen className="w-6 h-6" />}
            title="Practice Mode"
            description="Check your answer instantly after each question. Great for learning — no time pressure."
          />
        </div>
      </section>

      {/* ═══════════ Start Test Button ═══════════ */}
      <section className="max-w-5xl mx-auto px-4 pb-20 text-center">
        <button
          disabled={!validatedData || startingValidated}
          onClick={handleStartTest}
          className={`relative overflow-hidden inline-flex items-center justify-center gap-2.5 px-8 py-4 text-lg font-bold rounded-2xl shadow-lg transition-all cursor-pointer ${
            startingValidated
              ? 'bg-slate-900 text-white cursor-wait scale-[0.98]'
              : validatedData
              ? 'bg-indigo-600 text-white hover:bg-indigo-700 hover:shadow-xl active:scale-[0.98]'
              : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
          }`}
        >
          {startingValidated ? (
            <ActionButtonLoadingContent tone="indigo" label="Opening Instructions..." size="sm" />
          ) : (
            <>
              <Play className="w-5 h-5" />
              <span>Start Test</span>
            </>
          )}
        </button>
        {!validatedData && !hasErrors && (
          <p className="mt-3 text-sm text-slate-400">Load a valid JSON above to enable this button.</p>
        )}
        {hasErrors && (
          <p className="mt-3 text-sm text-red-500">Fix the errors above before starting.</p>
        )}
      </section>

      {/* ═══════════ Footer ═══════════ */}
      <footer className="border-t border-slate-200 py-8 bg-white text-center text-xs text-slate-500 mt-auto">
        <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/logo.avif" alt="Abhiyantra Logo" className="w-8 h-8 object-contain rounded-lg" />
            <span className="font-bold text-slate-800 text-sm">abhiyantra</span>
            <span className="text-slate-400">|</span>
            <span className="text-slate-500">Competitive Examination Portal (GATE &amp; JEE Mains)</span>
          </div>
          <span>&copy; {new Date().getFullYear()} Abhiyantra. Built for serious aspirants.</span>
        </div>
      </footer>

      {showPaymentModal && (
        <Suspense fallback={null}>
          <PaymentModal
            isOpen={showPaymentModal}
            onClose={() => setShowPaymentModal(false)}
            onSuccess={async () => {
              setShowPaymentModal(false);
              await refreshUser();
            }}
          />
        </Suspense>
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

function ModeCard({
  active,
  onClick,
  icon,
  title,
  description,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  description: string;
  badge?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`relative text-left p-5 rounded-2xl border-2 transition-all cursor-pointer ${
        active
          ? 'border-indigo-600 bg-indigo-50 shadow-md'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
      }`}
    >
      {badge && (
        <span className="absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wider bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">
          {badge}
        </span>
      )}
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${
          active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
        }`}
      >
        {icon}
      </div>
      <h3 className={`text-base font-semibold ${active ? 'text-indigo-700' : 'text-slate-800'}`}>
        {title}
      </h3>
      <p className="mt-1 text-sm text-slate-500 leading-relaxed">{description}</p>
    </button>
  );
}
