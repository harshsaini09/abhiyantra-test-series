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
  Crown,
  BookOpen,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { PaymentModal } from '../components/PaymentModal';
import { PromoCodeRedeemCard } from '../components/PromoCodeRedeemCard';
import { useAuth } from '../context/AuthContext';
import { hasExamPassAccess, hasJamLecturesAccess, hasRankPushAccess } from '../utils/passAccess';
import { useLivePlanCatalog } from '../utils/useLivePlans';
import type { PricingPlan, PromoPreviewResponse } from '../types';

interface StoreCatalogItem {
  plan: PricingPlan;
  tag: string;
  accent: string;
  badgeBg: string;
  icon: 'rankpush' | 'gate' | 'jam' | 'jee' | 'all' | 'board';
  highlightNote?: string;
  isOwned: boolean;
  openHref: string;
  openLabel: string;
}

export default function StorePage({ highlightOffer = false }: { highlightOffer?: boolean }) {
  const { user, refreshUser } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<PricingPlan | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [activeDiscountPromo, setActiveDiscountPromo] = useState<PromoPreviewResponse | null>(null);
  const { planMap, getPlan } = useLivePlanCatalog();
  const jamTestsLivePrice = planMap['jam-complete-pass']?.price ?? 99;

  const getCardDiscountPrice = (plan: PricingPlan) => {
    if (
      !activeDiscountPromo ||
      activeDiscountPromo.promoType !== 'DISCOUNT_PERCENT' ||
      !activeDiscountPromo.discountPercent
    ) {
      return null;
    }
    if (activeDiscountPromo.targetPlanId !== 'ALL' && activeDiscountPromo.targetPlanId !== plan.id) {
      return null;
    }
    const finalPrice = Math.max(1, Math.round((plan.price * (100 - activeDiscountPromo.discountPercent)) / 100));
    return { finalPrice, pct: activeDiscountPromo.discountPercent, code: activeDiscountPromo.code };
  };

  const ownsAllAccess =
    Boolean(user?.isSubscribed) &&
    (user?.subscriptionTier || '').toLowerCase().trim() === 'complete-pro-pass' &&
    hasExamPassAccess(user, 'GATE');
  const ownsRankPush = hasRankPushAccess(user);
  const ownsGate = hasExamPassAccess(user, 'GATE');
  const ownsJamTests = hasExamPassAccess(user, 'IIT_JAM');
  const ownsJamCombo = hasJamLecturesAccess(user);
  const ownsJee = hasExamPassAccess(user, 'JEE_MAINS');
  const ownsClass12 = Boolean(user?.isSubscribed) && ['complete-pro-pass', 'class-12-pcm-pass'].includes((user?.subscriptionTier || '').toLowerCase().trim());
  const ownsClass10 = Boolean(user?.isSubscribed) && ['complete-pro-pass', 'class-10-pass'].includes((user?.subscriptionTier || '').toLowerCase().trim());

  const rawItems: StoreCatalogItem[] = [
    {
      plan: {
        id: 'complete-pro-pass',
        name: 'All-Access Complete Pro Pass (All Exams)',
        price: 499,
        originalPrice: 1499,
        discountBadge: '80% OFF · Best Value',
        durationDays: 365,
        popular: true,
        features: [
          'Unlock GATE, JEE Main + Adv, IIT JAM, Class 12 PCM & Class 10',
          'Full Authentic CBT Mock Tests & All Subject/Topic Papers',
          'Custom Test Builder + Mistake Notebook + Rank Predictor',
          'Save ₹600+ vs buying individual exam packs separately',
          'Valid for 1 Full Year (Through 2027 Examinations)',
        ],
      },
      tag: 'Most Popular · All-Access',
      accent: 'from-indigo-600 via-purple-600 to-pink-600',
      badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      icon: 'all',
      highlightNote: 'Best Value — Ek pass mein saare competitive & board exams',
      isOwned: ownsAllAccess,
      openHref: '/test-series',
      openLabel: 'Open All-Access Portal',
    },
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
      highlightNote: '81 Rank Push tests + step-by-step solutions miss mat karein',
      isOwned: ownsRankPush,
      openHref: '/test-series',
      openLabel: 'Open Rank Push Tests',
    },
    {
      plan: {
        id: 'gate-complete-pass',
        name: 'GATE CSE & DA Complete Mock Test Series (2026/2027)',
        price: 299,
        originalPrice: 999,
        discountBadge: '70% OFF · Launch Offer',
        durationDays: 365,
        popular: false,
        features: [
          'Full 65-Question Authentic GATE CBT Mock Tests (DA, CSE, AE, CE)',
          'Subject-Wise, Chapter-Wise & Engineering Maths Papers',
          'Custom Test Builder + Mistake Notebook + Rank Predictor',
          'Valid for 1 Full Year (Through GATE 2027)',
        ],
      },
      tag: 'GATE CSE & DA',
      accent: 'from-indigo-600 to-violet-600',
      badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      icon: 'gate',
      isOwned: ownsGate,
      openHref: '/test-series',
      openLabel: 'Open GATE Test Series',
    },
    {
      plan: {
        id: 'jee-complete-pass',
        name: 'JEE Main + Advanced Complete Mock Series (2026/2027)',
        price: 299,
        originalPrice: 999,
        discountBadge: '70% OFF · NTA + Adv',
        durationDays: 365,
        popular: false,
        features: [
          'Full 75-Question Authentic JEE Main & Advanced CBT Mock Tests',
          'Physics, Chemistry & Mathematics (+4, -1 Marking Scheme)',
          'Custom Test Builder, Mistake Notebook & Percentile Predictor',
          'Valid for 1 Full Year (Through JEE 2027)',
        ],
      },
      tag: 'JEE Main + Adv',
      accent: 'from-cyan-600 to-blue-600',
      badgeBg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      icon: 'jee',
      isOwned: ownsJee,
      openHref: '/test-series',
      openLabel: 'Open JEE Test Series',
    },
    {
      plan: {
        id: 'class-12-pcm-pass',
        name: 'Class 12 PCM Board + CUET Test Series',
        price: 199,
        originalPrice: 699,
        discountBadge: '72% OFF · Board Special',
        durationDays: 365,
        popular: false,
        features: [
          'Physics, Chemistry & Mathematics Chapter & Full-Length Tests',
          'CBSE / ISC / UP Board Pattern Objective + Subjective Practice',
          'Detailed Step-by-Step Solutions & Mistake Notebook',
          'Class 12 Leaderboard & Daily Performance Tracking',
        ],
      },
      tag: 'Class 12 PCM',
      accent: 'from-emerald-600 to-teal-600',
      badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      icon: 'board',
      isOwned: ownsClass12,
      openHref: '/academics',
      openLabel: 'Open Class 12 Portal',
    },
    {
      plan: {
        id: 'class-10-pass',
        name: 'Class 10 Board Foundation Test Series',
        price: 149,
        originalPrice: 499,
        discountBadge: '70% OFF · Foundation Pack',
        durationDays: 365,
        popular: false,
        features: [
          'Mathematics & Science Chapter-Wise + Full Board Mock Tests',
          'NCERT & Board Exam Pattern Practice with Instant Scoring',
          'Detailed Solutions & Mistake Notebook',
          'Class 10 Leaderboard & Daily Goal Tracking',
        ],
      },
      tag: 'Class 10',
      accent: 'from-sky-600 to-indigo-600',
      badgeBg: 'bg-sky-50 text-sky-700 border-sky-200',
      icon: 'board',
      isOwned: ownsClass10,
      openHref: '/academics',
      openLabel: 'Open Class 10 Portal',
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
          `All 33 Authentic IIT JAM CBT Mock & Topic Tests (₹${jamTestsLivePrice} Pass Included)`,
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
  ];

  const items: StoreCatalogItem[] = rawItems.map((entry) => ({
    ...entry,
    plan: getPlan(entry.plan.id, entry.plan),
  }));

  const allAccessBannerPlan = items[0].plan;
  const allAccessDiscountPct =
    allAccessBannerPlan.originalPrice > 0
      ? Math.max(0, Math.round(((allAccessBannerPlan.originalPrice - allAccessBannerPlan.price) / allAccessBannerPlan.originalPrice) * 100))
      : 80;

  const handleBuy = (plan: PricingPlan) => {
    setSelectedPlan(plan);
    setIsPaymentOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* All-Access Offer Banner (Synced with Ad Copy: ₹499, ₹1,499 Anchor, 80% OFF) */}
        <section className="rounded-3xl bg-gradient-to-r from-indigo-700 via-purple-700 to-rose-600 text-white p-5 sm:p-7 shadow-xl border border-indigo-400/30 relative overflow-hidden">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black uppercase tracking-wider shadow-xs">
                  <Sparkles className="w-3.5 h-3.5" />
                  {allAccessDiscountPct}% OFF · Limited Time Offer
                </span>
                {highlightOffer && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-bold text-white">
                    Official Reel Offer
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-3xl font-black tracking-tight leading-tight">
                {allAccessBannerPlan.name.split('(')[0].trim()} at{' '}
                <span className="text-amber-300">₹{allAccessBannerPlan.price.toLocaleString('en-IN')}</span>{' '}
                {allAccessBannerPlan.originalPrice > allAccessBannerPlan.price && (
                  <span className="text-base sm:text-xl font-bold text-white/70 line-through">
                    ₹{allAccessBannerPlan.originalPrice.toLocaleString('en-IN')}
                  </span>
                )}
              </h2>
              <p className="text-xs sm:text-sm text-indigo-100 leading-relaxed font-medium">
                1 Year All-Access across GATE, JEE Main &amp; Adv, IIT JAM, Class 12 PCM &amp; Class 10 +{' '}
                <strong className="text-white">FREE Daily Practice Tests &amp; Revision Games</strong>.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0 w-full md:w-auto">
              {ownsAllAccess ? (
                <Link
                  to="/test-series"
                  className="w-full md:min-w-[220px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-black shadow-lg transition"
                >
                  <span>Open All-Access Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => handleBuy(items[0].plan)}
                  className="w-full md:min-w-[220px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black shadow-lg transition cursor-pointer active:scale-[0.98]"
                >
                  <span>Unlock All-Access — ₹{allAccessBannerPlan.price.toLocaleString('en-IN')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              <Link
                to="/test-series"
                className="w-full md:min-w-[220px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold transition"
              >
                <span>Try FREE Daily Practice &amp; Games</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* Student Promo Code Redemption */}
        <PromoCodeRedeemCard
          id="promo"
          activeDiscount={activeDiscountPromo}
          onDiscountSelected={setActiveDiscountPromo}
        />

        {/* Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-8 shadow-lg relative overflow-hidden">
          <div className="relative z-10 max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                <ShoppingBag className="w-3.5 h-3.5" />
                Abhiyantra Official Store
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-extrabold text-emerald-200">
                <Sparkles className="w-3.5 h-3.5" />
                Launch Season Offer · Introductory Pricing
              </div>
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
              item.icon === 'all'
                ? Crown
                : item.icon === 'rankpush'
                ? Flame
                : item.icon === 'jam'
                ? Sparkles
                : item.icon === 'jee'
                ? Atom
                : item.icon === 'board'
                ? BookOpen
                : GraduationCap;

            return (
              <div
                key={item.plan.id}
                className={`bg-white rounded-3xl border shadow-sm hover:shadow-xl transition-all flex flex-col justify-between overflow-hidden ${
                  item.icon === 'all'
                    ? 'border-indigo-400 ring-2 ring-indigo-300/70'
                    : item.icon === 'rankpush'
                    ? 'border-orange-300 ring-2 ring-orange-200/70'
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

                    {(() => {
                      const disc = !item.isOwned ? getCardDiscountPrice(item.plan) : null;
                      return (
                        <div className="space-y-1">
                          <div className="flex items-baseline gap-2.5 flex-wrap">
                            <span className="text-3xl font-black text-slate-900">
                              ₹{(disc ? disc.finalPrice : item.plan.price).toLocaleString('en-IN')}
                            </span>
                            <span className="text-sm font-bold text-slate-400 line-through">
                              ₹{(disc ? item.plan.price : item.plan.originalPrice).toLocaleString('en-IN')}
                            </span>
                            <span className="text-xs font-bold text-slate-500">· 365 days</span>
                          </div>
                          {disc && (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">
                              {disc.pct}% OFF with code {disc.code}
                            </span>
                          )}
                        </div>
                      );
                    })()}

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
                      <span>
                        Unlock Now — ₹
                        {(!item.isOwned && getCardDiscountPrice(item.plan)?.finalPrice || item.plan.price).toLocaleString('en-IN')}
                      </span>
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
        initialDiscountPromo={activeDiscountPromo}
        onSuccess={() => {
          setActiveDiscountPromo(null);
          void refreshUser();
          setIsPaymentOpen(false);
        }}
      />
    </div>
  );
}
