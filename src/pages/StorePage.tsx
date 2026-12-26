import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  Sparkles,
  CheckCircle2,
  Flame,
  ArrowRight,
  GraduationCap,
  Atom,
  Code2,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { PaymentModal } from '../components/PaymentModal';
import { useAuth } from '../context/AuthContext';
import { hasExamPassAccess, hasJamLecturesAccess, hasRankPushAccess } from '../utils/passAccess';
import type { PricingPlan } from '../types';

interface StoreCatalogItem {
  plan: PricingPlan;
  tag: string;
  accent: string;
  badgeBg: string;
  icon: 'rankpush' | 'gate' | 'jam' | 'jee';
  highlightNote?: string;
  isOwned: boolean;
  openHref: string;
  openLabel: string;
}

export default function StorePage() {
  const { user, refreshUser } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<PricingPlan | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);

  const ownsRankPush = hasRankPushAccess(user);
  const ownsGate = hasExamPassAccess(user, 'GATE');
  const ownsJamTests = hasExamPassAccess(user, 'IIT_JAM');
  const ownsJamCombo = hasJamLecturesAccess(user);
  const ownsJee = hasExamPassAccess(user, 'JEE_MAINS');

  const items: StoreCatalogItem[] = [
    {
      plan: {
        id: 'gate-rank-push-pass',
        name: 'GATE DA Rank Push Series (81 Topic Tests)',
        price: 129,
        originalPrice: 999,
        discountBadge: '87% OFF · Separate Pack',
        durationDays: 365,
        popular: true,
        features: [
          '81 Dedicated Topic-Wise Medium–Hard Tests (1,053 Questions)',
          'Covers AI, ML, Probability, Linear Algebra, Calculus, DSA & DBMS',
          '20-Mark Timed Topic Drills with GATE Marking Scheme',
          'Detailed Step-by-Step Solutions & Concept Breakdowns',
          'Separate Rank Push Access · Valid for 1 Full Year',
        ],
      },
      tag: 'GATE DA · Rank Push',
      accent: 'from-orange-500 via-rose-500 to-amber-500',
      badgeBg: 'bg-orange-50 text-orange-700 border-orange-200',
      icon: 'rankpush',
      highlightNote: 'Exclusive Pack — Not included in the ₹59 GATE Pro Pass',
      isOwned: ownsRankPush,
      openHref: '/test-series',
      openLabel: 'Open Rank Push Tests',
    },
    {
      plan: {
        id: 'gate-complete-pass',
        name: 'GATE Complete Mock Test Series (2026/2027)',
        price: 59,
        originalPrice: 499,
        discountBadge: '88% OFF · Best Value',
        durationDays: 365,
        popular: false,
        features: [
          'Full 65-Question Authentic GATE CBT Mock Tests (DA, AE, CE)',
          'Subject-Wise, Chapter-Wise & Engineering Maths Papers',
          'Custom Test Builder + Mistake Notebook + Rank Predictor',
          'Valid for 1 Full Year (Through GATE 2027)',
        ],
      },
      tag: 'GATE · All Branches',
      accent: 'from-indigo-600 to-violet-600',
      badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      icon: 'gate',
      isOwned: ownsGate,
      openHref: '/test-series',
      openLabel: 'Open GATE Test Series',
    },
    {
      plan: {
        id: 'jam-lectures-combo-pass',
        name: 'IIT JAM Complete Combo (Lectures + Test Series)',
        price: 299,
        originalPrice: 1499,
        discountBadge: '80% OFF · Complete Combo',
        durationDays: 365,
        popular: true,
        features: [
          'Full Access to All IIT JAM Video Lectures (Live & Upcoming)',
          'All 33 Authentic IIT JAM CBT Mock & Topic Tests (₹99 Pass Included)',
          'Custom Test Builder, Mistake Notebook & Rank Predictor',
          'Valid for 1 Full Year (Through IIT JAM 2027)',
        ],
      },
      tag: 'IIT JAM · Lectures + Tests',
      accent: 'from-violet-600 to-fuchsia-600',
      badgeBg: 'bg-violet-50 text-violet-700 border-violet-200',
      icon: 'jam',
      isOwned: ownsJamCombo,
      openHref: '/jam/lectures',
      openLabel: 'Open IIT JAM Portal',
    },
    {
      plan: {
        id: 'jam-complete-pass',
        name: 'IIT JAM Test Series Pass (Tests Only)',
        price: 99,
        originalPrice: 499,
        discountBadge: '80% OFF · Tests Only',
        durationDays: 365,
        popular: false,
        features: [
          'All 33 IIT JAM Biotechnology & Mathematics CBT Tests (870 Qs)',
          'Full 60-Question Mocks + Subject Packs + Daily Revision Drills',
          'Step-by-Step Solutions, Mistake Notebook & Rank Predictor',
          'Valid for 1 Full Year (Through IIT JAM 2027)',
        ],
      },
      tag: 'IIT JAM · Tests Only',
      accent: 'from-purple-600 to-indigo-600',
      badgeBg: 'bg-purple-50 text-purple-700 border-purple-200',
      icon: 'jam',
      isOwned: ownsJamTests,
      openHref: '/test-series',
      openLabel: 'Open IIT JAM Tests',
    },
    {
      plan: {
        id: 'jee-complete-pass',
        name: 'JEE Mains Complete Mock Test Series (2026/2027)',
        price: 59,
        originalPrice: 499,
        discountBadge: '88% OFF · NTA Pattern',
        durationDays: 365,
        popular: false,
        features: [
          'Full 75-Question Authentic JEE Mains NTA CBT Mock Tests',
          'Physics, Chemistry & Mathematics (+4, -1 Marking Scheme)',
          'Custom Test Builder, Mistake Notebook & Percentile Predictor',
          'Valid for 1 Full Year (Through JEE 2027)',
        ],
      },
      tag: 'JEE Mains',
      accent: 'from-cyan-600 to-blue-600',
      badgeBg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      icon: 'jee',
      isOwned: ownsJee,
      openHref: '/test-series',
      openLabel: 'Open JEE Test Series',
    },
  ];

  const handleBuy = (plan: PricingPlan) => {
    setSelectedPlan(plan);
    setIsPaymentOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-10 shadow-xl relative overflow-hidden">
          <div className="relative z-10 max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-extrabold uppercase tracking-wider text-amber-300">
              <ShoppingBag className="w-3.5 h-3.5" />
              Abhiyantra Official Store
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
              Unlock Dedicated Test Series, Rank Push Packs &amp; Combos
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-medium">
              Har exam aur har preparation level ke liye alag pack. Instant Razorpay activation — jo pack aap unlock karenge, uske saare tests turant khul jayenge.
            </p>
          </div>
        </section>

        {/* Catalog Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
          {items.map((item) => {
            const IconComp =
              item.icon === 'rankpush'
                ? Flame
                : item.icon === 'jam'
                ? Sparkles
                : item.icon === 'jee'
                ? Atom
                : GraduationCap;

            return (
              <div
                key={item.plan.id}
                className={`bg-white rounded-3xl border shadow-sm hover:shadow-xl transition-all flex flex-col justify-between overflow-hidden ${
                  item.icon === 'rankpush'
                    ? 'border-orange-300 ring-2 ring-orange-200/70 md:col-span-2 lg:col-span-1'
                    : 'border-slate-200'
                }`}
              >
                <div>
                  <div className={`h-2 w-full bg-gradient-to-r ${item.accent}`} />
                  <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${item.badgeBg}`}
                      >
                        <IconComp className="w-3.5 h-3.5" />
                        {item.tag}
                      </span>
                      {item.isOwned ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Active
                        </span>
                      ) : (
                        <span className="text-[11px] font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                          {item.plan.discountBadge}
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="text-lg font-black text-slate-900 leading-snug">{item.plan.name}</h2>
                      {item.highlightNote && (
                        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-orange-700 bg-orange-50 px-2 py-0.5 rounded-lg">
                          <Lock className="w-3 h-3 shrink-0" />
                          {item.highlightNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-baseline gap-2.5">
                      <span className="text-3xl font-black text-slate-900">₹{item.plan.price}</span>
                      <span className="text-sm font-bold text-slate-400 line-through">
                        ₹{item.plan.originalPrice}
                      </span>
                      <span className="text-xs font-bold text-slate-500">· 365 days</span>
                    </div>

                    <ul className="space-y-2 pt-1">
                      {item.plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2 text-xs font-semibold text-slate-600">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="p-5 sm:p-6 pt-0">
                  {item.isOwned ? (
                    <Link
                      to={item.openHref}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold transition shadow-sm"
                    >
                      <span>{item.openLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleBuy(item.plan)}
                      className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-gradient-to-r ${item.accent} text-white text-xs sm:text-sm font-extrabold transition shadow-md hover:opacity-95 cursor-pointer`}
                    >
                      <span>Unlock Now — ₹{item.plan.price}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Skills & Coding Courses Card */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between overflow-hidden">
            <div>
              <div className="h-2 w-full bg-gradient-to-r from-emerald-500 to-teal-600" />
              <div className="p-5 sm:p-6 space-y-4">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Code2 className="w-3.5 h-3.5" />
                  Skills &amp; Python IDE
                </span>
                <h2 className="text-lg font-black text-slate-900">Coding Courses &amp; Interactive Labs</h2>
                <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                  In-browser Python compiler, project workspaces, aur skill-track modules explore karein.
                </p>
              </div>
            </div>
            <div className="p-5 sm:p-6 pt-0">
              <Link
                to="/skills"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-extrabold transition"
              >
                <span>Browse Skill Courses</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>

        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 pt-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Secured by Razorpay · Instant auto-activation after payment</span>
        </div>
      </main>

      <PaymentModal
        isOpen={isPaymentOpen}
        onClose={() => setIsPaymentOpen(false)}
        selectedPlan={selectedPlan}
        onSuccess={() => {
          void refreshUser();
          setIsPaymentOpen(false);
        }}
      />
    </div>
  );
}
