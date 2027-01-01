import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Play,
  CheckCircle,
  BookOpen,
  RotateCcw,
  ChevronRight,
  Sparkles,
  Database,
  Users,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { AuthGateModal } from '../components/AuthGate';
import { sampleTestData } from '../utils/sampleData';
import { hasInProgressTest } from '../utils/storage';
import { useAuth } from '../context/AuthContext';
import { hasExamPassAccess } from '../utils/passAccess';
import { prefetchRouteChunk } from '../App';
import { useLivePlanCatalog } from '../utils/useLivePlans';

const PaymentModal = lazy(() =>
  import('../components/PaymentModal').then((m) => ({ default: m.PaymentModal }))
);

export default function LandingPage() {
  const navigate = useNavigate();
  const { user, targetExam } = useAuth();
  const activeLandingExam = targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : targetExam === 'IIT_JAM' ? 'IIT_JAM' : 'GATE';
  const hasActivePassForLanding = Boolean(user && hasExamPassAccess(user, activeLandingExam));
  const { planMap } = useLivePlanCatalog();
  const jamTestsLivePrice = planMap['jam-complete-pass']?.price ?? 99;
  const landingPassPrice =
    activeLandingExam === 'JEE_MAINS'
      ? planMap['jee-complete-pass']?.price ?? 299
      : planMap['gate-complete-pass']?.price ?? 299;
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showResumeBanner, setShowResumeBanner] = useState(false);
  const swipeStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setShowResumeBanner(hasInProgressTest());
  }, []);

  const handleTrySample = () => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    navigate('/test-instructions', { state: { testData: sampleTestData, mode: 'exam' } });
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 flex flex-col">
      <Navbar />

      {/* ═══════════ Resume Banner ═══════════ */}
      {showResumeBanner && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2 text-amber-800">
              <RotateCcw className="w-5 h-5 shrink-0" />
              <span className="text-sm font-medium">
                You have a test in progress. Would you like to continue?
              </span>
            </div>
            <button
              onClick={() => navigate('/test')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 transition-colors cursor-pointer"
            >
              Resume Test
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ═══════════ Bloomscroll Quick-Launch Aurora Reels CTA ═══════════ */}
      <section className="bg-white border-b border-slate-200/80 py-4 sm:py-5">
        <div className="max-w-6xl mx-auto px-4 flex flex-col items-center text-center">
          <div className="w-full max-w-md sm:max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => navigate('/bloomscroll')}
              onPointerDown={(e) => {
                swipeStartXRef.current = e.clientX;
              }}
              onPointerUp={(e) => {
                if (swipeStartXRef.current !== null && Math.abs(e.clientX - swipeStartXRef.current) > 36) {
                  navigate('/bloomscroll');
                }
                swipeStartXRef.current = null;
              }}
              onMouseEnter={() => prefetchRouteChunk('/bloomscroll')}
              onTouchStart={() => prefetchRouteChunk('/bloomscroll')}
              className="group w-full p-[1.5px] rounded-2xl sm:rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-fuchsia-500 shadow-[0_8px_30px_-6px_rgba(20,184,166,0.45)] hover:shadow-[0_12px_36px_-4px_rgba(99,102,241,0.55)] hover:-translate-y-0.5 active:scale-[0.99] transition-all duration-200 cursor-pointer touch-pan-y"
            >
              <div className="w-full bg-slate-950/95 group-hover:bg-slate-900/95 rounded-[14px] sm:rounded-full px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl sm:rounded-full bg-gradient-to-br from-emerald-400 via-teal-500 to-indigo-600 flex items-center justify-center shadow-md shadow-emerald-500/30 group-hover:scale-105 group-hover:rotate-3 transition-transform shrink-0">
                    <Sparkles className="w-5 h-5 text-white" />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-sm sm:text-base tracking-tight bg-gradient-to-r from-white via-emerald-100 to-cyan-200 bg-clip-text text-transparent">
                        Bloomscroll
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[9px] font-extrabold uppercase tracking-wider text-emerald-300 shrink-0">
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                        </span>
                        Live
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs font-medium text-slate-300 truncate">
                      Swipe · Solve · Build Your Streak 🔥
                    </p>
                  </div>
                </div>

                <span className="px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl sm:rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 group-hover:from-emerald-300 group-hover:to-cyan-300 text-slate-950 text-xs font-black tracking-tight flex items-center gap-1 shadow-md shadow-emerald-500/25 shrink-0 whitespace-nowrap transition-all">
                  <span>Start</span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform stroke-[2.75]" />
                </span>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* ═══════════ Dual CBT Exam Portals & Hero Section ═══════════ */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white py-12 md:py-16">
        <div className="absolute inset-0 opacity-20 pointer-events-none">
          <div className="absolute top-10 left-1/4 w-80 h-80 bg-emerald-500/20 rounded-full blur-3xl" />
          <div className="absolute bottom-10 right-1/4 w-96 h-96 bg-indigo-500/20 rounded-full blur-3xl" />
        </div>

        <div className="relative max-w-5xl mx-auto px-4 text-center flex flex-col items-center">
          <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md rounded-full px-4 py-1.5 text-xs font-bold tracking-wide text-emerald-300 border border-emerald-400/30 mb-4 shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>Official Abhiyantra Computer-Based Examination Portals</span>
          </div>

          <h1 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight leading-tight text-white max-w-3xl">
            The Engine of Engineering Excellence
          </h1>
          <p className="mt-3 text-xs sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Real exam simulation environment for <strong className="text-white font-bold">GATE</strong>, <strong className="text-white font-bold">IIT JAM</strong> &amp; <strong className="text-white font-bold">JEE Mains</strong> with official marking blueprints, TCS-iON / NTA user interfaces, virtual calculator, and deep performance analytics.
          </p>

          {/* Quick Action CTAs */}
          <div className="mt-8 flex flex-col sm:flex-row flex-wrap justify-center gap-3 w-full sm:w-auto max-w-md sm:max-w-none">
            {hasActivePassForLanding ? (
              <div className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-sm font-bold rounded-xl shadow-xs cursor-default">
                <CheckCircle className="w-4 h-4 text-emerald-400" />
                <span>Pro Pass Active</span>
              </div>
            ) : (
              <button
                onClick={() => setShowPaymentModal(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 text-sm font-black rounded-xl shadow-lg hover:shadow-amber-500/25 transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-slate-950 fill-current" />
                {activeLandingExam === 'IIT_JAM' ? `Get IIT JAM Pass (From ₹${jamTestsLivePrice})` : `Get Full Pass (₹${landingPassPrice})`}
              </button>
            )}
            <button
              onClick={() => navigate('/test-series')}
              onMouseEnter={() => prefetchRouteChunk('/test-series')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl shadow-md transition-all cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              Browse Test Series
            </button>
            <button
              onClick={() => {
                const isStaff =
                  user?.role === 'ADMIN' ||
                  user?.role === 'TEACHER' ||
                  ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
                navigate(isStaff ? '/my-personal-tests' : '/report-cards?tab=personal-series');
              }}
              onMouseEnter={() => prefetchRouteChunk('/report-cards')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold rounded-xl border border-slate-600 transition-all cursor-pointer"
            >
              <Database className="w-4 h-4 text-indigo-400" />
              My Personal Tests
            </button>
            <button
              onClick={handleTrySample}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold rounded-xl border border-white/20 transition-all cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Try Free Sample
            </button>
          </div>
        </div>
      </section>

      {/* ═══════════ Founding Faculty & Mentors Section ═══════════ */}
      <section className="w-full bg-slate-50 border-b border-slate-200/80 py-12 sm:py-16 flex-1">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-teal-100 text-teal-800 border border-teal-200 mb-2">
              <Users className="w-3.5 h-3.5 text-teal-600" />
              Meet Your Mentors
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Guided by India's Top Educators &amp; Researchers
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
              Curated exam content, question papers, and authentic simulation designed by educators with decades of combined teaching and research experience.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Deepika Sheel */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs hover:shadow-md transition-shadow flex flex-col">
              <div className="flex items-center gap-4 mb-4">
                <img
                  src="/mentors/Deepika.avif"
                  alt="Deepika Sheel"
                  loading="lazy"
                  decoding="async"
                  className="w-18 h-18 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-teal-500 shadow-xs"
                />
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Deepika Sheel</h3>
                  <p className="text-xs font-bold text-teal-700 uppercase tracking-wide">
                    Educator — Physics &amp; Civil Engineering
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed flex-1">
                5+ years of dedicated teaching experience. Mentored numerous students securing top ranks in GATE, JEE Mains, and NEET examinations.
              </p>
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600">
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">IIT Kanpur</span>
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">DEI</span>
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">ex-TCS</span>
              </div>
            </div>

            {/* Aman Sheel */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs hover:shadow-md transition-shadow flex flex-col">
              <div className="flex items-center gap-4 mb-4">
                <img
                  src="/mentors/Aman.avif"
                  alt="Aman Sheel"
                  loading="lazy"
                  decoding="async"
                  className="w-18 h-18 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-amber-500 shadow-xs"
                />
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Aman Sheel</h3>
                  <p className="text-xs font-bold text-amber-700 uppercase tracking-wide">
                    Educator — Chemistry &amp; Civil Engineering
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed flex-1">
                10+ years of teaching experience. Mentored rank holders in GATE, JEE Mains, JEE Advanced, and NEET across India.
              </p>
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600">
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">DEI</span>
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">MIT Boston</span>
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">IIT-BHU</span>
              </div>
            </div>

            {/* Anmol Twickley */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs hover:shadow-md transition-shadow flex flex-col">
              <div className="flex items-center gap-4 mb-4">
                <img
                  src="/mentors/Anmol.avif"
                  alt="Anmol Twickley"
                  loading="lazy"
                  decoding="async"
                  className="w-18 h-18 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-indigo-500 shadow-xs"
                />
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Anmol Twickley</h3>
                  <p className="text-xs font-bold text-indigo-700 uppercase tracking-wide">
                    Educator — Mathematics &amp; Data Science
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed flex-1">
                Specialized in higher engineering mathematics, calculus, probability, and foundational data science &amp; artificial intelligence for GATE aspirants.
              </p>
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600">
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">IIT Madras</span>
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">Data Science</span>
                <span className="bg-slate-100 px-2 py-0.5 rounded-md">AI / ML</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════ Footer ═══════════ */}
      <footer className="border-t border-slate-200 py-8 bg-white text-center text-xs text-slate-500">
        <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/logo.avif" alt="Abhiyantra Logo" className="w-8 h-8 object-contain rounded-lg" />
            <span className="font-bold text-slate-800 text-sm">abhiyantra</span>
            <span className="text-slate-400">|</span>
            <span className="text-slate-500">Competitive Examination Portal (GATE, IIT JAM &amp; JEE Mains)</span>
          </div>
          <p className="text-slate-400">
            &copy; {new Date().getFullYear()} abhiyantra. All rights reserved.
          </p>
        </div>
      </footer>

      {/* 0% Fee UPI Paywall Modal (Lazy Loaded) */}
      {showPaymentModal && (
        <Suspense fallback={null}>
          <PaymentModal
            isOpen={showPaymentModal}
            onClose={() => setShowPaymentModal(false)}
            onSuccess={() => {
              // Keep modal open so student sees Pass Activated celebration & CTA
            }}
          />
        </Suspense>
      )}

      <AuthGateModal
        open={showAuthModal}
        title="Sign in to Try Free Sample Test"
        description="Please sign in with your Google email ID to attempt the free sample test."
        onClose={() => setShowAuthModal(false)}
        onAuthenticated={() =>
          navigate('/test-instructions', { state: { testData: sampleTestData, mode: 'exam' } })
        }
      />
    </div>
  );
}
