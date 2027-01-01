import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Zap,
  ArrowRight,
  AlertCircle,
  Loader2,
  Lock,
  CreditCard,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { GoogleLogin } from '@react-oauth/google';
import {
  createRazorpayOrderApi,
  verifyRazorpayPaymentApi,
} from '../utils/api';
import { PromoCodeRedeemCard } from './PromoCodeRedeemCard';
import {
  getTierExamScope,
  hasExamPassAccess,
  hasJamLecturesAccess,
  hasSpecificPlanOwnership,
} from '../utils/passAccess';
import { getStoredUtm } from '../utils/utm';
import { useLivePlanCatalog } from '../utils/useLivePlans';
import type { PricingPlan, PromoPreviewResponse } from '../types';

function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if ((window as any).Razorpay) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]') as HTMLScriptElement | null;
    if (existing) {
      if ((window as any).Razorpay) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay SDK')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Network error loading payment gateway. Check internet connection.'));
    document.head.appendChild(script);
  });
}

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedPlan?: PricingPlan | null;
  initialDiscountPromo?: PromoPreviewResponse | null;
  onSuccess?: () => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  selectedPlan,
  initialDiscountPromo = null,
  onSuccess,
}) => {
  const navigate = useNavigate();
  const { user, login, refreshUser, targetExam } = useAuth();
  const isEnrolledJee = user?.targetExam === 'JEE_MAINS' || (!user?.targetExam && targetExam === 'JEE_MAINS');
  const isEnrolledJam = user?.targetExam === 'IIT_JAM' || (!user?.targetExam && targetExam === 'IIT_JAM');

  const defaultPlan: PricingPlan = isEnrolledJee
    ? {
        id: 'jee-complete-pass',
        name: 'JEE Main + Advanced Complete Mock Series (2026/2027)',
        price: 299,
        originalPrice: 999,
        discountBadge: '70% OFF · NTA + Adv',
        durationDays: 365,
        popular: true,
        features: [
          'Full 75-Question Authentic JEE Mains NTA CBT Mock Tests',
          'JEE Mains Authentic Marking Scheme (+4, -1)',
          'Mistake Revision Notebook & 1-Click Retest',
          'AI Weak Topic Diagnosis & Ranking Insights',
        ],
      }
    : isEnrolledJam
    ? {
        id: 'jam-complete-pass',
        name: 'IIT JAM Test Series Pass (Tests Only)',
        price: 99,
        originalPrice: 499,
        discountBadge: '80% OFF - Tests Only',
        durationDays: 365,
        popular: false,
        features: [
          'Full 60-Question Authentic IIT JAM CBT Mock Tests (MCQ + MSQ + NAT)',
          'IIT JAM Official Marking Scheme (+1, -1/3 & +2, -2/3)',
          'Mistake Revision Notebook & 1-Click Retest',
          'Test Series Only · Video Lectures not included',
        ],
      }
    : {
        id: 'gate-complete-pass',
        name: 'GATE CSE & DA Complete Mock Test Series (2026/2027)',
        price: 299,
        originalPrice: 999,
        discountBadge: '70% OFF · Launch Offer',
        durationDays: 365,
        popular: true,
        features: [
          'Full 65-Question Authentic GATE CBT Mock Tests',
          'GATE Authentic Marking Scheme (+1, -1/3 & +2, -2/3)',
          'Mistake Revision Notebook & 1-Click Retest',
          'AI Weak Topic Diagnosis & Ranking Insights',
        ],
      };

  const jamComboPlan: PricingPlan = {
    id: 'jam-lectures-combo-pass',
    name: 'IIT JAM Complete Combo — Video Lectures + Test Series',
    price: 299,
    originalPrice: 1499,
    discountBadge: '80% OFF - Lectures + Tests',
    durationDays: 365,
    popular: true,
    features: [
      'All IIT JAM Video Lectures (Live & Upcoming Modules)',
      'All 60-Question Authentic IIT JAM CBT Mock Tests',
      'Official IIT JAM Marking Scheme (+1, -1/3 & +2, -2/3)',
      'Mistake Revision Notebook & Weak Topic Analytics',
    ],
  };

  const { getPlan } = useLivePlanCatalog();
  const [jamChoice, setJamChoice] = useState<'jam-complete-pass' | 'jam-lectures-combo-pass'>('jam-complete-pass');
  useEffect(() => {
    if (!isOpen) return;
    if (selectedPlan?.id === 'jam-lectures-combo-pass' || selectedPlan?.id === 'jam-complete-pass') {
      setJamChoice(selectedPlan.id);
    } else if (isEnrolledJam && hasExamPassAccess(user, 'IIT_JAM') && !hasJamLecturesAccess(user)) {
      setJamChoice('jam-lectures-combo-pass');
    } else {
      setJamChoice('jam-complete-pass');
    }
  }, [isOpen, selectedPlan?.id, isEnrolledJam, user]);

  const showJamSwitch = Boolean(
    !selectedPlan && isEnrolledJam && !hasJamLecturesAccess(user)
  );
  const rawPlan: PricingPlan = showJamSwitch
    ? (jamChoice === 'jam-lectures-combo-pass' ? jamComboPlan : defaultPlan)
    : (selectedPlan || defaultPlan);
  const plan: PricingPlan = getPlan(rawPlan.id, rawPlan);
  const jamTestsLivePlan = getPlan('jam-complete-pass');
  const jamComboLivePlan = getPlan('jam-lectures-combo-pass', jamComboPlan);
  const isSkillPlan = plan.id.startsWith('skill-');
  const isJamComboPlan = plan.id === 'jam-lectures-combo-pass';
  const isBoardPlan = plan.id === 'class-12-pcm-pass' || plan.id === 'class-10-pass';
  const isAllAccessPlan = plan.id === 'complete-pro-pass';
  const isRankPushPlan = plan.id === 'gate-rank-push-pass';
  const planScope = getTierExamScope(plan.id) || (isEnrolledJee ? 'JEE_MAINS' : isEnrolledJam ? 'IIT_JAM' : 'GATE');
  const hasActivePassForPlan = hasSpecificPlanOwnership(user, plan.id);

  const [loadingRazorpay, setLoadingRazorpay] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [verifiedPaymentId, setVerifiedPaymentId] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<PromoPreviewResponse | null>(initialDiscountPromo);

  useEffect(() => {
    setAppliedDiscount(initialDiscountPromo);
  }, [initialDiscountPromo, isOpen]);

  const activeDiscountForPlan =
    appliedDiscount &&
    appliedDiscount.promoType === 'DISCOUNT_PERCENT' &&
    appliedDiscount.discountPercent &&
    (appliedDiscount.targetPlanId === 'ALL' || appliedDiscount.targetPlanId === plan.id)
      ? appliedDiscount
      : null;

  const effectivePrice = activeDiscountForPlan
    ? Math.max(1, Math.round((plan.price * (100 - (activeDiscountForPlan.discountPercent || 0))) / 100))
    : plan.price;

  useEffect(() => {
    if (!isOpen) {
      setErrorMessage('');
      setIsSuccess(false);
      setVerifiedPaymentId('');
      setLoadingRazorpay(false);
      return;
    }
    void loadRazorpayCheckoutScript().catch(() => {});
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loadingRazorpay) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loadingRazorpay, onClose]);

  if (!isOpen) return null;

  const handleRazorpayCheckout = async () => {
    if (!user) {
      setErrorMessage('Please sign in with Google first before completing checkout.');
      return;
    }

    if (hasActivePassForPlan) {
      setErrorMessage(`You already have an active ${planScope === 'JEE_MAINS' ? 'JEE Mains' : planScope === 'IIT_JAM' ? 'IIT JAM' : 'GATE'} Pro Pass! No additional purchase is required.`);
      return;
    }

    setLoadingRazorpay(true);
    setErrorMessage('');

    try {
      await loadRazorpayCheckoutScript();

      // 1. Minimum amount validation (100 paise = ₹1)
      const amountInPaise = Math.round(effectivePrice * 100);
      if (amountInPaise < 100) {
        throw new Error('Minimum order amount must be at least 100 paise.');
      }

      // 2. Call backend order creation endpoint
      const utm = getStoredUtm();
      const orderData = await createRazorpayOrderApi(amountInPaise, `rcpt_${Date.now()}`, {
        planId: plan.id,
        planName: plan.name,
        userEmail: user.email,
        ...(activeDiscountForPlan ? { promoCode: activeDiscountForPlan.code } : {}),
        ...(utm || {}),
      });

      const keyId =
        orderData.key_id ||
        (import.meta as any).env?.VITE_RAZORPAY_KEY_ID ||
        'rzp_live_U3v62oDNcKSdvL';

      // 3. Open Razorpay Standard Checkout modal
      const options = {
        key: keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'Abhiyantra Examination Platform',
        description: plan.name,
        image: '/logo.avif',
        order_id: orderData.order_id,
        prefill: {
          name: user.name,
          email: user.email,
        },
        theme: {
          color: '#4f46e5',
        },
        modal: {
          ondismiss: () => {
            setLoadingRazorpay(false);
          },
        },
        handler: async (response: any) => {
          try {
            // 4. Verify payment signature on backend
            const verifyRes = await verifyRazorpayPaymentApi({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              planId: plan.id,
              planName: plan.name,
              amount: effectivePrice,
              userEmail: user.email,
              userName: user.name,
              ...(utm || {}),
            });

            setVerifiedPaymentId(response.razorpay_payment_id || verifyRes.payment_id || '');
            await refreshUser();
            setIsSuccess(true);
            if (onSuccess) onSuccess();
          } catch (verifyErr: any) {
            setErrorMessage(verifyErr.message || 'Payment signature verification failed.');
          } finally {
            setLoadingRazorpay(false);
          }
        },
      };

      if (!(window as any).Razorpay) {
        throw new Error('Razorpay SDK failed to load. Please verify your network connection.');
      }

      const rzp = new (window as any).Razorpay(options);
      rzp.on('payment.failed', (failRes: any) => {
        setLoadingRazorpay(false);
        const desc = failRes?.error?.description || 'Payment failed or was cancelled.';
        setErrorMessage(desc);
      });

      rzp.open();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to initiate Razorpay checkout.');
      setLoadingRazorpay(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-indigo-800 text-white p-4 sm:p-6 relative shrink-0">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex flex-wrap items-center gap-2 mb-1.5 pr-8">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
              <Zap className="w-3.5 h-3.5 text-emerald-300" />
              Instant Auto-Activation
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/10 text-white border border-white/20">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-200" />
              Razorpay Secured
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            Unlock Abhiyantra{' '}
            {isAllAccessPlan
              ? 'All-Access Complete Pro Pass'
              : isRankPushPlan
              ? 'GATE DA Rank Push Pass'
              : plan.id === 'class-12-pcm-pass'
              ? 'Class 12 PCM Board Pass'
              : plan.id === 'class-10-pass'
              ? 'Class 10 Board Pass'
              : isSkillPlan
              ? 'Skill Course & Coding Lab'
              : planScope === 'JEE_MAINS'
              ? 'JEE Mains Pass'
              : isJamComboPlan
              ? 'IIT JAM Lectures + Tests'
              : planScope === 'IIT_JAM'
              ? 'IIT JAM Test Series Pass'
              : 'GATE Pass'}
          </h2>
          <p className="text-xs sm:text-sm text-indigo-100 mt-1">
            {isAllAccessPlan
              ? 'One pass to unlock GATE, JEE Main + Adv, IIT JAM, Class 10 & Class 12 PCM test series for 1 full year.'
              : isRankPushPlan
              ? '81 dedicated medium-hard topic tests for GATE DA rank improvement.'
              : isBoardPlan
              ? 'Instant access to full Class chapter tests, daily practice sets, and step-by-step evaluation.'
              : isSkillPlan
              ? 'Instant access to guided coding video lessons, lesson quizzes, and the cloud Python IDE.'
              : isJamComboPlan
              ? 'Instant access to all IIT JAM Video Lectures (live & upcoming) plus every IIT JAM mock test series.'
              : `Instant, automated access to all authentic ${planScope === 'JEE_MAINS' ? 'JEE Mains' : planScope === 'IIT_JAM' ? 'IIT JAM' : 'GATE'} CBT mock tests and mistake revision.`}
          </p>
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 min-h-0">
          {isSuccess ? (
            /* Success State */
            <div className="text-center py-6 px-3 space-y-4 animate-in zoom-in-95 duration-300">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner ring-8 ring-emerald-50">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div>
                <h3 className="text-2xl font-bold text-slate-900">Pass Activated Successfully!</h3>
                <p className="text-sm text-slate-600 mt-1.5 max-w-sm mx-auto">
                  Your payment has been verified by Razorpay. You now have full, unrestricted access to all 65-question authentic mock tests, solution reviews, and mistake retests!
                </p>
              </div>

              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-left text-xs text-emerald-900 space-y-1.5">
                <div className="flex justify-between">
                  <span className="font-semibold text-emerald-800">Plan:</span>
                  <span className="font-medium">{plan.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-emerald-800">Validity:</span>
                  <span className="font-medium">365 Days (Full Year)</span>
                </div>
                {verifiedPaymentId && (
                  <div className="flex justify-between">
                    <span className="font-semibold text-emerald-800">Payment ID:</span>
                    <span className="font-mono text-[11px]">{verifiedPaymentId}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="font-semibold text-emerald-800">Status:</span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Auto-Verified & Active
                  </span>
                </div>
              </div>

              <button
                onClick={() => {
                  onClose();
                  if (plan.id === 'gate-booster-pass' || plan.id === 'jee-booster-pass' || plan.price === 29) {
                    navigate('/test-series');
                  } else {
                    navigate('/');
                  }
                }}
                className="w-full py-3.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-lg shadow-indigo-600/25 transition-all text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {plan.id === 'gate-booster-pass' || plan.id === 'jee-booster-pass' || plan.price === 29
                    ? 'Go to Dedicated Test Series'
                    : 'Go to Full Mock Tests & Start Practicing'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {/* Optional IIT JAM Pass Switcher: ₹99 Tests Only vs ₹299 Video Lectures + Tests Combo */}
              {showJamSwitch && (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    disabled={hasExamPassAccess(user, 'IIT_JAM')}
                    onClick={() => setJamChoice('jam-complete-pass')}
                    className={`px-3 py-2 rounded-lg text-left transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                      jamChoice === 'jam-complete-pass'
                        ? 'bg-white shadow-xs border border-indigo-200 text-slate-900'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <p className="text-[11px] font-black">Test Series Only · ₹{jamTestsLivePlan.price}</p>
                    <p className="text-[10px] text-slate-500">All IIT JAM Mock Tests</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setJamChoice('jam-lectures-combo-pass')}
                    className={`px-3 py-2 rounded-lg text-left transition cursor-pointer ${
                      jamChoice === 'jam-lectures-combo-pass'
                        ? 'bg-white shadow-xs border border-violet-300 text-violet-950'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <p className="text-[11px] font-black">Lectures + Tests · ₹{jamComboLivePlan.price}</p>
                    <p className="text-[10px] text-violet-700 font-semibold">Complete Video Combo</p>
                  </button>
                </div>
              )}

              {/* Selected Plan Summary Card */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{plan.name}</span>
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full">
                      {plan.discountBadge}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">Valid for {plan.durationDays} days · All mock tests unlocked</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xl font-extrabold text-slate-900">₹{effectivePrice}</div>
                  <div className="text-xs text-slate-400 line-through">
                    ₹{activeDiscountForPlan ? plan.price : plan.originalPrice}
                  </div>
                  {activeDiscountForPlan && (
                    <div className="text-[10px] font-extrabold text-emerald-700">
                      {activeDiscountForPlan.discountPercent}% OFF ({activeDiscountForPlan.code})
                    </div>
                  )}
                </div>
              </div>

              {/* What is Included Checklist */}
              <div className="bg-indigo-50/50 border border-indigo-100/70 rounded-xl p-3.5 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  Included in this pass
                </span>
                <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-700">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {planScope === 'JEE_MAINS'
                        ? '75-Question Authentic JEE Mains NTA CBT Mock Tests'
                        : planScope === 'IIT_JAM'
                        ? isJamComboPlan
                          ? 'All IIT JAM Video Lectures (Live & Upcoming Modules)'
                          : '60-Question Authentic IIT JAM CBT Mock Tests (Tests Only)'
                        : '65-Question Authentic GATE CBT Mock Tests'}
                    </span>
                  </div>
                  {isJamComboPlan && (
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>All 60-Question Authentic IIT JAM CBT Mock Tests Included</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {planScope === 'JEE_MAINS'
                        ? 'Official NTA Marking Scheme (+4, -1) & Detailed Solutions'
                        : planScope === 'IIT_JAM'
                        ? 'Official IIT JAM Marking Scheme (+1, -1/3 & +2, -2/3)'
                        : 'Official Marking Scheme (+1, -1/3 & +2, -2/3) + Virtual Calculator'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Mistake Notebook & 1-Click Retest Engine</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Subject Mastery Breakdown & All-India Percentile</span>
                  </div>
                </div>
              </div>

              {/* Error Alert */}
              {errorMessage && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Security & Guarantee Trust Card */}
              <div className="border border-slate-200/80 rounded-xl p-3 bg-slate-50/70 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="text-[11px] text-slate-600 leading-tight">
                  <span className="font-bold text-slate-800 block mb-0.5">Automated Signature Verification</span>
                  Zero manual UTR entry needed. Subscription is activated within seconds of successful payment.
                </div>
              </div>

              {!hasActivePassForPlan && (
                <PromoCodeRedeemCard
                  compact
                  planId={plan.id}
                  activeDiscount={activeDiscountForPlan}
                  onDiscountSelected={setAppliedDiscount}
                  onRedeemed={() => {
                    setIsSuccess(true);
                    onSuccess?.();
                  }}
                />
              )}
            </>
          )}
        </div>

        {/* Pinned Primary Razorpay Action + Footer */}
        {!isSuccess && (
          <div className="border-t border-slate-200 bg-white px-4 sm:px-6 pt-3 pb-2.5 space-y-2 shrink-0">
            {!user ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-col items-center gap-2 text-center">
                <p className="text-xs font-bold text-slate-700">
                  Sign in with Google first to link this pass to your email ID:
                </p>
                <GoogleLogin
                  onSuccess={async (cred) => {
                    if (cred.credential) {
                      const ok = await login(cred.credential);
                      if (!ok) {
                        setErrorMessage('Google sign-in failed. Please try again.');
                      } else {
                        setErrorMessage('');
                      }
                    }
                  }}
                  onError={() => setErrorMessage('Google Sign-In failed. Please try again.')}
                  shape="pill"
                  size="medium"
                  text="continue_with"
                />
              </div>
            ) : (
            <button
              type="button"
              onClick={handleRazorpayCheckout}
              disabled={loadingRazorpay || hasActivePassForPlan}
              className={`w-full py-3.5 px-4 font-extrabold rounded-xl shadow-lg flex items-center justify-center gap-2 text-xs sm:text-sm transition-all ${
                hasActivePassForPlan
                  ? 'bg-emerald-50 border-2 border-emerald-300 text-emerald-800 shadow-none cursor-not-allowed opacity-90'
                  : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 text-white shadow-indigo-600/25 cursor-pointer active:scale-[0.99] disabled:opacity-75 disabled:cursor-wait'
              }`}
            >
              {hasActivePassForPlan ? (
                <>
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>Pro Pass Already Active For Your Account</span>
                </>
              ) : loadingRazorpay ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>Opening Secure Checkout...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0" />
                  <span>Pay ₹{effectivePrice} &amp; Unlock Instant Pro Access</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
            )}

            <div className="flex flex-col items-center gap-0.5 text-center">
              <p className="text-[11px] text-slate-600 font-medium flex flex-wrap items-center justify-center gap-1">
                <CreditCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Supports <strong>UPI</strong>, <strong>Cards</strong>, <strong>NetBanking</strong> &amp; <strong>Cred</strong></span>
              </p>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="bg-slate-50 border-t border-slate-100 px-4 sm:px-6 py-2.5 text-center text-[11px] text-slate-500 flex items-center justify-center gap-2 sm:gap-4 flex-wrap shrink-0">
          <span className="flex items-center gap-1 font-medium text-slate-700">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            256-Bit SSL Encrypted
          </span>
          <span>•</span>
          <span>Powered by Razorpay Standard Checkout</span>
          <span>•</span>
          <span>Instant Activation</span>
        </div>
      </div>
    </div>
  );
};
