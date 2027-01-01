import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  GraduationCap,
  Atom,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Calculator,
  Ban,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { ACTIVE_GATE_PAPERS, formatGatePaperLabel } from '../utils/gatePapers';
import { loadTestState } from '../utils/storage';

const EXAM_ONBOARDING_PATHS = [
  '/competitive',
  '/exams',
  '/test-series',
  '/series',
  '/question-bank',
  '/qbank',
  '/custom-builder',
  '/test-builder',
  '/builder',
  '/bloomscroll',
  '/my-personal-tests',
  '/pricing',
  '/test',
  '/test-instructions',
  '/instructions',
  '/report',
  '/report-cards',
];

export const ExamOnboardingModal: React.FC = () => {
  const location = useLocation();
  const { user, setTargetExam } = useAuth();
  const [step, setStep] = useState<'EXAM_SELECT' | 'GATE_BRANCH_SELECT'>('EXAM_SELECT');
  const [selectedGateSubject, setSelectedGateSubject] = useState<string>('DA');
  const [savingExam, setSavingExam] = useState<'GATE' | 'JEE_MAINS' | 'IIT_JAM' | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setSaveError(null);
    setSavingExam(null);
    setSelectedGateSubject(user?.gateSubject || 'DA');
    setStep(user?.targetExam === 'GATE' && !user?.gateSubject ? 'GATE_BRANCH_SELECT' : 'EXAM_SELECT');
  }, [user?.id, user?.targetExam, user?.gateSubject]);

  const routeState = (location.state as any) || {};
  const savedTestCat = location.pathname === '/test' ? loadTestState()?.testData?.examCategory : null;
  const isAcademicsFlow =
    location.pathname.startsWith('/academics') ||
    routeState.portalMode === 'ACADEMICS' ||
    routeState.testData?.examCategory === 'OTHER' ||
    routeState.results?.examCategory === 'OTHER' ||
    savedTestCat === 'OTHER';

  const isStaff =
    user?.role === 'ADMIN' ||
    user?.role === 'TEACHER' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  // Only prompt target exam selection when inside competitive exam routes for student accounts
  const isExamRoute =
    !isAcademicsFlow &&
    EXAM_ONBOARDING_PATHS.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));
  const needsTrackOrBranch =
    user &&
    !isStaff &&
    user.role === 'STUDENT' &&
    (user.targetExam === null || user.targetExam === undefined || (user.targetExam === 'GATE' && !user.gateSubject));

  const shouldShow = Boolean(isExamRoute && needsTrackOrBranch);

  if (!shouldShow) return null;

  const handleSelectExam = (exam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM') => {
    setSaveError(null);
    if (exam === 'GATE') {
      setStep('GATE_BRANCH_SELECT');
    } else {
      handleFinalSubmit(exam);
    }
  };

  const handleFinalSubmit = async (exam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM', gateSubject?: string) => {
    try {
      setSavingExam(exam);
      setSaveError(null);
      await setTargetExam(exam, exam === 'GATE' ? gateSubject || selectedGateSubject : null);
    } catch (err: any) {
      setSaveError(err?.message || 'Could not save your exam preference. Please try again.');
    } finally {
      setSavingExam(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-md flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-10 shadow-2xl border border-slate-200 text-center space-y-6 relative overflow-y-auto max-h-[92dvh] my-auto">
        {saveError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
            {saveError}
          </div>
        )}
        {/* Background glow decorative */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        {step === 'EXAM_SELECT' ? (
          /* ═══════════ STEP 1: Main Track Selection (GATE vs JEE Mains) ═══════════ */
          <>
            {/* Header */}
            <div className="space-y-3 relative z-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Welcome to Abhiyantra</span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Which Exam Are You Preparing For?
              </h2>

              <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-relaxed">
                Select your target competitive examination track below. You can switch your exam track or add School/College anytime in Settings.
              </p>
            </div>

            {/* Exam Cards Selection Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-left relative z-10">
              {/* Card 1: GATE Examination */}
              <div
                onClick={() => !savingExam && handleSelectExam('GATE')}
                className="group rounded-3xl p-6 border-2 border-slate-200 hover:border-indigo-600 bg-slate-50/50 hover:bg-indigo-50/20 shadow-xs hover:shadow-xl transition-all cursor-pointer flex flex-col justify-between space-y-4 relative"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                      <GraduationCap className="w-6 h-6" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                      IIT Pattern
                    </span>
                  </div>

                  <div>
                    <h3 className="font-black text-lg text-slate-900 group-hover:text-indigo-700 transition-colors">
                      GATE Examination
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Graduate Aptitude Test in Engineering for M.Tech admissions and PSU recruitment.
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200/60 text-[11px] text-slate-600">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Data Science &amp; AI (DA), Aerospace (AE), &amp; Core</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>65 Questions · 100 Marks · 180 Minutes</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calculator className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Virtual Scientific Calculator Available</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingExam !== null}
                  className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  <span>Select GATE &amp; Choose Branch</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>
              </div>

              {/* Card 2: JEE Mains Examination */}
              <div
                onClick={() => !savingExam && handleSelectExam('JEE_MAINS')}
                className="group rounded-3xl p-6 border-2 border-slate-200 hover:border-cyan-600 bg-slate-50/50 hover:bg-cyan-50/20 shadow-xs hover:shadow-xl transition-all cursor-pointer flex flex-col justify-between space-y-4 relative"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-cyan-100 text-cyan-700 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                      <Atom className="w-6 h-6" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-cyan-100 text-cyan-800">
                      NTA Pattern
                    </span>
                  </div>

                  <div>
                    <h3 className="font-black text-lg text-slate-900 group-hover:text-cyan-700 transition-colors">
                      JEE Mains Examination
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Joint Entrance Examination for admissions into prestigious NITs, IIITs, and CFTIs.
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200/60 text-[11px] text-slate-600">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                      <span>Physics, Chemistry &amp; Mathematics</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                      <span>75 Questions · 300 Marks (+4 / -1 Marking)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Ban className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span>Strict NTA Standard (No Calculator)</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingExam !== null}
                  className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 active:bg-cyan-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-cyan-600/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  {savingExam === 'JEE_MAINS' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Setting Up JEE Mains...</span>
                    </>
                  ) : (
                    <>
                      <span>Select JEE Mains Exam</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </>
                  )}
                </button>
              </div>

              {/* Card 3: IIT JAM Examination */}
              <div
                onClick={() => !savingExam && handleSelectExam('IIT_JAM')}
                className="group rounded-3xl p-5 sm:p-6 border-2 border-slate-200 hover:border-violet-600 bg-slate-50/50 hover:bg-violet-50/20 shadow-xs hover:shadow-xl transition-all cursor-pointer flex flex-col justify-between space-y-4 relative"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-violet-100 text-violet-800">
                      M.Sc. Entrance
                    </span>
                  </div>

                  <div>
                    <h3 className="font-black text-lg text-slate-900 group-hover:text-violet-700 transition-colors">
                      IIT JAM Examination
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Joint Admission Test for Masters across IITs &amp; IISc.
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200/60 text-[11px] text-slate-600">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                      <span>60 Questions · 100 Marks · 180 Minutes</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                      <span>MCQ, MSQ &amp; NAT Sections</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calculator className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Virtual Scientific Calculator Available</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingExam !== null}
                  className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 active:bg-violet-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-violet-600/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  {savingExam === 'IIT_JAM' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Setting Up IIT JAM...</span>
                    </>
                  ) : (
                    <>
                      <span>Select IIT JAM Exam</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        ) : (
          /* ═══════════ STEP 2: GATE Core Branch Selection (DA vs AE) ═══════════ */
          <div className="space-y-6 relative z-10 text-left">
            {/* Navigation back */}
            <button
              type="button"
              onClick={() => setStep('EXAM_SELECT')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Exam Selection</span>
            </button>

            {/* Step 2 Header */}
            <div className="space-y-2 text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-extrabold uppercase bg-indigo-50 text-indigo-700 border border-indigo-200">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>GATE Paper Specialization</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Select Your GATE Core Subject / Branch
              </h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Choose your registered core paper. Your question papers, mocks, and analytics will be personalized for this branch.
              </p>
            </div>

            {/* Core Branch Selector Cards (Active: DA & AE) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {ACTIVE_GATE_PAPERS.map((paper) => {
                const isSelected = selectedGateSubject === paper.code;
                return (
                  <div
                    key={paper.code}
                    onClick={() => setSelectedGateSubject(paper.code)}
                    className={`rounded-2xl p-4.5 border-2 transition-all cursor-pointer flex flex-col justify-between space-y-3 relative ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/40 shadow-md ring-2 ring-indigo-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl">{paper.emoji}</span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-sm text-slate-900">
                              {paper.shortName}
                            </span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                              {paper.code}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400 block font-semibold uppercase tracking-wider mt-0.5">
                            Official Paper Code: {paper.code}
                          </span>
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {paper.description}
                    </p>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] font-bold text-slate-500">
                      <span>Full Mock &amp; Sectional Tests</span>
                      <span className={isSelected ? 'text-indigo-700' : 'text-slate-400'}>
                        {isSelected ? '✓ Selected Branch' : 'Click to Select'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Expandable Future Roster Note */}
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-600">
                <span className="text-sm">📌</span>
                <span className="text-[11px] font-medium">
                  Looking for other branches? Computer Science (CS), Mechanical (ME), Electronics (EC) and other 27 official papers will be added soon.
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex flex-col sm:flex-row items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep('EXAM_SELECT')}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer text-center"
              >
                Back
              </button>

              <button
                type="button"
                disabled={savingExam !== null || !selectedGateSubject}
                onClick={() => handleFinalSubmit('GATE', selectedGateSubject)}
                className="w-full flex-1 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 transition-all cursor-pointer disabled:opacity-50"
              >
                {savingExam === 'GATE' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Enrolling in GATE ({selectedGateSubject})...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      Confirm &amp; Enter Portal — {formatGatePaperLabel(selectedGateSubject)}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Bottom Note */}
        <p className="text-[11px] text-slate-400">
          This is a one-time competitive track selection. All school, board &amp; college papers under the <strong>Other</strong> category remain free for all students.
        </p>
      </div>
    </div>
  );
};

export default ExamOnboardingModal;
