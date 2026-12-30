import React, { useEffect, useState } from 'react';
import { Tag, CheckCircle2, AlertCircle, Loader2, Sparkles, Clock, Percent, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchMyPromoStatusApi,
  previewPromoCodeApi,
  redeemPromoCodeApi,
} from '../utils/api';
import type {
  MyPromoStatusResponse,
  PromoPreviewResponse,
  RedeemPromoResponse,
} from '../types';

interface PromoCodeRedeemCardProps {
  compact?: boolean;
  id?: string;
  planId?: string;
  activeDiscount?: PromoPreviewResponse | null;
  onRedeemed?: (res: RedeemPromoResponse) => void;
  onDiscountSelected?: (discount: PromoPreviewResponse | null) => void;
}

export const PromoCodeRedeemCard: React.FC<PromoCodeRedeemCardProps> = ({
  compact = false,
  id,
  planId,
  activeDiscount = null,
  onRedeemed,
  onDiscountSelected,
}) => {
  const { user, refreshUser } = useAuth();
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<RedeemPromoResponse | null>(null);
  const [existingStatus, setExistingStatus] = useState<MyPromoStatusResponse | null>(null);

  useEffect(() => {
    let active = true;
    if (!user) {
      setExistingStatus(null);
      return;
    }
    fetchMyPromoStatusApi()
      .then((res) => {
        if (active) setExistingStatus(res);
      })
      .catch(() => {
        // optional prefill status
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!user) {
      setError('Please sign in with Google first to apply a promo code.');
      return;
    }

    const cleaned = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleaned) {
      setError('Please enter your promo code.');
      return;
    }

    setSubmitting(true);
    try {
      const preview = await previewPromoCodeApi(cleaned, planId);
      if (preview.promoType === 'DISCOUNT_PERCENT') {
        onDiscountSelected?.(preview);
        setCode('');
        return;
      }

      const res = await redeemPromoCodeApi(cleaned);
      setSuccess(res);
      setCode('');
      onDiscountSelected?.(null);
      setExistingStatus({
        hasRedeemed: true,
        redemption: {
          code: res.code,
          promoType: 'FREE_ACCESS',
          targetPlanId: res.targetPlanId,
          targetPlanName: res.targetPlanName,
          durationDays: res.durationDays,
          grantedUntil: res.grantedUntil,
          redeemedAt: new Date().toISOString(),
          isActive: true,
        },
      });
      await refreshUser();
      onRedeemed?.(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to apply this promo code.');
    } finally {
      setSubmitting(false);
    }
  };

  if (existingStatus?.hasRedeemed && existingStatus.redemption && !success) {
    const r = existingStatus.redemption;
    const expiryStr = new Date(r.grantedUntil).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const isDiscount = r.promoType === 'DISCOUNT_PERCENT';
    return (
      <div
        id={id}
        className={`rounded-2xl border ${
          r.isActive ? 'bg-emerald-50/80 border-emerald-200' : 'bg-slate-100 border-slate-200'
        } ${compact ? 'p-3' : 'p-4 sm:p-5'}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                r.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {r.isActive ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-black text-slate-900">
                Promo Code Applied: <span className="font-mono text-indigo-700">{r.code}</span>
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                <strong>{r.targetPlanName}</strong>{' '}
                {isDiscount
                  ? `(${r.discountPercent}% OFF · Paid ₹${r.paidAmountInr ?? 0})`
                  : `(${r.durationDays} days free)`}{' '}
                &middot; {r.isActive ? `Active until ${expiryStr}` : `Expired on ${expiryStr}`}
              </p>
            </div>
          </div>
          <span
            className={`self-start sm:self-center px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
              r.isActive ? 'bg-emerald-600 text-white' : 'bg-slate-300 text-slate-700'
            }`}
          >
            {r.isActive ? 'Promo Active' : 'Ended'}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      id={id}
      className={`rounded-2xl bg-white border border-indigo-200/90 shadow-xs ${
        compact ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
            <Tag className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className={`${compact ? 'text-xs' : 'text-sm sm:text-base'} font-black text-slate-900`}>
              Have a Promo or Discount Code?
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Apply a % discount coupon (e.g. 10% / 20% OFF) or a Free Pass / 1-Year scholarship code.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto shrink-0">
          <input
            type="text"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              if (error) setError(null);
            }}
            placeholder="ENTER CODE (e.g. SAVE20)"
            maxLength={32}
            disabled={submitting}
            className="w-full sm:w-52 px-3 py-2 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-xs font-mono font-bold uppercase tracking-wider text-slate-900 bg-slate-50 placeholder:text-slate-400 placeholder:font-sans placeholder:tracking-normal"
          />
          <button
            type="submit"
            disabled={submitting || !code.trim()}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Applying...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Apply Code</span>
              </>
            )}
          </button>
        </form>
      </div>

      {!user && (
        <p className="mt-2 text-[11px] text-amber-700 font-semibold">
          Sign in with Google from the top bar first to redeem a promo code on your account.
        </p>
      )}

      {activeDiscount && activeDiscount.promoType === 'DISCOUNT_PERCENT' && (
        <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Percent className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-bold">
              Discount Applied: <span className="font-mono text-indigo-700">{activeDiscount.code}</span> &mdash;{' '}
              {activeDiscount.discountPercent}% OFF on {activeDiscount.targetPlanName}
              {activeDiscount.finalPrice !== undefined && activeDiscount.originalPrice !== undefined
                ? ` (₹${activeDiscount.finalPrice} instead of ₹${activeDiscount.originalPrice})`
                : ' — click Unlock / Buy on any eligible pass below!'}
            </span>
          </div>
          {onDiscountSelected && (
            <button
              type="button"
              onClick={() => onDiscountSelected(null)}
              className="p-1 text-emerald-700 hover:text-rose-600 rounded-lg transition cursor-pointer shrink-0"
              title="Remove discount code"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mt-2.5 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            {success.message} Active until{' '}
            {new Date(success.grantedUntil).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })}
            .
          </span>
        </div>
      )}
    </div>
  );
};

export default PromoCodeRedeemCard;
