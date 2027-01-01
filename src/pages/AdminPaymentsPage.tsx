import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  IndianRupee,
  Users,
  Copy,
  Check,
  AlertTriangle,
  ArrowLeft,
  RefreshCw,
  Loader2,
  GraduationCap,
  Sparkles,
  Megaphone,
  Tag,
  Plus,
  Trash2,
  Power,
  BadgePercent,
  RotateCcw,
  Save,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAdminPaymentsApi,
  fetchAdminUsersApi,
  updateUserRoleApi,
  syncRazorpayPaymentsApi,
  fetchAdminPromoCodesApi,
  createAdminPromoCodeApi,
  updateAdminPromoCodeApi,
  deleteAdminPromoCodeApi,
  fetchAdminPlanPricingApi,
  updateAdminPlanPricingApi,
  resetAdminPlanPricingApi,
} from '../utils/api';
import type {
  PaymentRecord,
  PlatformUser,
  PromoCodeRecord,
  PromoRedemptionRecord,
  PromoEligiblePlanOption,
  AdminPlanConfig,
} from '../types';

interface PlanDraft {
  name: string;
  originalPrice: number;
  discountPercent: number;
  price: number;
  discountBadge: string;
  durationDays: number;
  popular: boolean;
}

function syncBadgePrefix(currentBadge: string, newPct: number): string {
  const trimmed = currentBadge.trim();
  if (/^\d{1,2}%\s*OFF/i.test(trimmed)) {
    return trimmed.replace(/^\d{1,2}%\s*OFF/i, `${newPct}% OFF`);
  }
  return trimmed || `${newPct}% OFF`;
}

export const AdminPaymentsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();

  const tabParam = (searchParams.get('tab') || '').toLowerCase();
  const [activeTab, setActiveTab] = useState<'PAYMENTS' | 'PRICING' | 'USERS' | 'CAMPAIGNS' | 'PROMO'>(
    tabParam === 'pricing'
      ? 'PRICING'
      : tabParam === 'promo'
      ? 'PROMO'
      : tabParam === 'users'
      ? 'USERS'
      : tabParam === 'campaigns'
      ? 'CAMPAIGNS'
      : 'PAYMENTS'
  );

  // Payments State
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, pending: 0, rejected: 0, revenue: 0 });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'VERIFIED'>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Users & Roles State
  const [usersList, setUsersList] = useState<PlatformUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  // Promo Codes State
  const [promoCodes, setPromoCodes] = useState<PromoCodeRecord[]>([]);
  const [promoRedemptions, setPromoRedemptions] = useState<PromoRedemptionRecord[]>([]);
  const [promoPlans, setPromoPlans] = useState<PromoEligiblePlanOption[]>([]);
  const [loadingPromos, setLoadingPromos] = useState(false);
  const [promoSearchTerm, setPromoSearchTerm] = useState('');
  const [promoFormType, setPromoFormType] = useState<'FREE_ACCESS' | 'DISCOUNT_PERCENT'>('FREE_ACCESS');
  const [promoFormDiscountPct, setPromoFormDiscountPct] = useState(20);
  const [promoFormCode, setPromoFormCode] = useState('');
  const [promoFormPlan, setPromoFormPlan] = useState('complete-pro-pass');
  const [promoFormDays, setPromoFormDays] = useState(30);
  const [promoFormLimitMode, setPromoFormLimitMode] = useState<'SINGLE' | 'LIMITED'>('SINGLE');
  const [promoFormMaxUses, setPromoFormMaxUses] = useState(25);
  const [promoFormExpiry, setPromoFormExpiry] = useState('');
  const [promoFormNote, setPromoFormNote] = useState('');
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [promoFormError, setPromoFormError] = useState<string | null>(null);
  const [togglingPromoId, setTogglingPromoId] = useState<string | null>(null);

  // Course & Plan Pricing State
  const [planConfigs, setPlanConfigs] = useState<AdminPlanConfig[]>([]);
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDraft>>({});
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [planSearchTerm, setPlanSearchTerm] = useState('');
  const [planCategoryFilter, setPlanCategoryFilter] = useState<string>('ALL');
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);
  const [savedPlanId, setSavedPlanId] = useState<string | null>(null);
  const [planFeedback, setPlanFeedback] = useState<Record<string, { type: 'ok' | 'err'; msg: string }>>({});

  const handleSyncRazorpay = async () => {
    setIsSyncing(true);
    try {
      const res = await syncRazorpayPaymentsApi();
      await loadPayments();
      await loadUsers();
      alert(`Razorpay Sync Complete!\n${res.syncedCount} new captured payment(s) synchronized.\nChecked ${res.totalChecked} recent Razorpay transactions.`);
    } catch (err: any) {
      alert(`Sync Error: ${err.message || 'Failed to sync with Razorpay.'}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const isMasterAdmin =
    user?.role === 'ADMIN' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  const loadPayments = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminPaymentsApi();
      if (data && data.payments) {
        setPayments(data.payments);
        setStats(data.stats || { total: 0, verified: 0, pending: 0, rejected: 0, revenue: 0 });
      }
    } catch (err) {
      console.error('Failed to load admin payments:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async () => {
    setLoadingUsers(true);
    try {
      const data = await fetchAdminUsersApi();
      if (data && data.users) {
        setUsersList(data.users);
      }
    } catch (err) {
      console.error('Failed to load admin users:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const loadPromoCodes = async () => {
    setLoadingPromos(true);
    try {
      const data = await fetchAdminPromoCodesApi();
      setPromoCodes(data.promoCodes || []);
      setPromoRedemptions(data.redemptions || []);
      setPromoPlans(data.availablePlans || []);
    } catch (err) {
      console.error('Failed to load promo codes:', err);
    } finally {
      setLoadingPromos(false);
    }
  };

  const buildDraftMap = (plans: AdminPlanConfig[]): Record<string, PlanDraft> => {
    const next: Record<string, PlanDraft> = {};
    for (const p of plans) {
      next[p.id] = {
        name: p.name,
        originalPrice: p.originalPrice,
        discountPercent: p.discountPercent,
        price: p.price,
        discountBadge: p.discountBadge,
        durationDays: p.durationDays,
        popular: Boolean(p.popular),
      };
    }
    return next;
  };

  const loadPlanConfigs = async () => {
    setLoadingPlans(true);
    try {
      const data = await fetchAdminPlanPricingApi();
      const loaded = data.plans || [];
      setPlanConfigs(loaded);
      setPlanDrafts(buildDraftMap(loaded));
    } catch (err) {
      console.error('Failed to load course pricing:', err);
    } finally {
      setLoadingPlans(false);
    }
  };

  useEffect(() => {
    if (isMasterAdmin) {
      loadPayments();
      loadPromoCodes();
      loadPlanConfigs();
    } else {
      setLoading(false);
    }
  }, [isMasterAdmin]);

  useEffect(() => {
    if (isMasterAdmin && (activeTab === 'USERS' || activeTab === 'CAMPAIGNS') && usersList.length === 0 && !loadingUsers) {
      loadUsers();
    }
    if (isMasterAdmin && activeTab === 'PROMO' && promoCodes.length === 0 && !loadingPromos) {
      loadPromoCodes();
    }
    if (isMasterAdmin && activeTab === 'PRICING' && planConfigs.length === 0 && !loadingPlans) {
      loadPlanConfigs();
    }
  }, [isMasterAdmin, activeTab]);

  const handlePlanMrpChange = (planId: string, rawVal: string) => {
    const mrp = rawVal === '' ? 0 : Math.max(0, Math.min(1000000, Math.round(Number(rawVal) || 0)));
    setPlanDrafts((prev) => {
      const cur = prev[planId];
      if (!cur) return prev;
      const safePrice = mrp > 0 ? Math.min(cur.price, mrp) : cur.price;
      const pct = mrp > 0 ? Math.max(0, Math.min(99, Math.round(((mrp - safePrice) / mrp) * 100))) : cur.discountPercent;
      return {
        ...prev,
        [planId]: {
          ...cur,
          originalPrice: mrp,
          price: safePrice,
          discountPercent: pct,
          discountBadge: syncBadgePrefix(cur.discountBadge, pct),
        },
      };
    });
  };

  const handlePlanDiscountChange = (planId: string, rawVal: string) => {
    const pct = rawVal === '' ? 0 : Math.max(0, Math.min(99, Math.round(Number(rawVal) || 0)));
    setPlanDrafts((prev) => {
      const cur = prev[planId];
      if (!cur) return prev;
      const computedPrice = Math.max(1, Math.min(cur.originalPrice || 1, Math.round(((cur.originalPrice || 1) * (100 - pct)) / 100)));
      return {
        ...prev,
        [planId]: {
          ...cur,
          discountPercent: pct,
          price: computedPrice,
          discountBadge: syncBadgePrefix(cur.discountBadge, pct),
        },
      };
    });
  };

  const handlePlanPriceChange = (planId: string, rawVal: string) => {
    const numeric = rawVal === '' ? 0 : Math.max(0, Math.round(Number(rawVal) || 0));
    setPlanDrafts((prev) => {
      const cur = prev[planId];
      if (!cur) return prev;
      const adjustedMrp = Math.max(cur.originalPrice, numeric);
      const pct = adjustedMrp > 0 ? Math.max(0, Math.min(99, Math.round(((adjustedMrp - numeric) / adjustedMrp) * 100))) : 0;
      return {
        ...prev,
        [planId]: {
          ...cur,
          originalPrice: adjustedMrp,
          price: numeric,
          discountPercent: pct,
          discountBadge: syncBadgePrefix(cur.discountBadge, pct),
        },
      };
    });
  };

  const handleSavePlanPricing = async (planId: string) => {
    const draft = planDrafts[planId];
    if (!draft) return;
    setSavingPlanId(planId);
    setPlanFeedback((prev) => {
      const copy = { ...prev };
      delete copy[planId];
      return copy;
    });
    try {
      const res = await updateAdminPlanPricingApi(planId, {
        name: draft.name,
        originalPrice: draft.originalPrice,
        price: draft.price,
        discountBadge: draft.discountBadge,
        durationDays: draft.durationDays,
        popular: draft.popular,
      });
      setPlanConfigs((prev) => prev.map((p) => (p.id === planId ? res.plan : p)));
      setPlanDrafts((prev) => ({
        ...prev,
        [planId]: {
          name: res.plan.name,
          originalPrice: res.plan.originalPrice,
          discountPercent: res.plan.discountPercent,
          price: res.plan.price,
          discountBadge: res.plan.discountBadge,
          durationDays: res.plan.durationDays,
          popular: Boolean(res.plan.popular),
        },
      }));
      setSavedPlanId(planId);
      setTimeout(() => setSavedPlanId((cur) => (cur === planId ? null : cur)), 2500);
      loadPromoCodes();
    } catch (err: any) {
      setPlanFeedback((prev) => ({
        ...prev,
        [planId]: { type: 'err', msg: err?.message || 'Failed to save pricing.' },
      }));
    } finally {
      setSavingPlanId(null);
    }
  };

  const handleResetPlanPricing = async (planId: string) => {
    if (!window.confirm('Reset this course/pass back to its default MRP, discount & final price?')) return;
    setSavingPlanId(planId);
    try {
      const res = await resetAdminPlanPricingApi(planId);
      setPlanConfigs((prev) => prev.map((p) => (p.id === planId ? res.plan : p)));
      setPlanDrafts((prev) => ({
        ...prev,
        [planId]: {
          name: res.plan.name,
          originalPrice: res.plan.originalPrice,
          discountPercent: res.plan.discountPercent,
          price: res.plan.price,
          discountBadge: res.plan.discountBadge,
          durationDays: res.plan.durationDays,
          popular: Boolean(res.plan.popular),
        },
      }));
      setPlanFeedback((prev) => ({
        ...prev,
        [planId]: { type: 'ok', msg: 'Reset to built-in default pricing.' },
      }));
      loadPromoCodes();
    } catch (err: any) {
      setPlanFeedback((prev) => ({
        ...prev,
        [planId]: { type: 'err', msg: err?.message || 'Failed to reset pricing.' },
      }));
    } finally {
      setSavingPlanId(null);
    }
  };

  const handleGenerateRandomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    if (promoFormType === 'DISCOUNT_PERCENT') {
      setPromoFormCode(`SAVE${promoFormDiscountPct}-${suffix}`);
    } else {
      setPromoFormCode(`ABHY${promoFormDays}-${suffix}`);
    }
  };

  const handleCreatePromoCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoFormError(null);
    const cleanedCode = promoFormCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanedCode) {
      setPromoFormError('Please enter or generate a promo code.');
      return;
    }
    const maxUses = promoFormLimitMode === 'SINGLE' ? 1 : Math.max(1, Number(promoFormMaxUses) || 1);
    setCreatingPromo(true);
    try {
      await createAdminPromoCodeApi({
        code: cleanedCode,
        promoType: promoFormType,
        discountPercent: promoFormType === 'DISCOUNT_PERCENT' ? Math.max(1, Math.min(99, Number(promoFormDiscountPct) || 10)) : null,
        targetPlanId: promoFormPlan,
        durationDays: promoFormType === 'FREE_ACCESS' ? Math.max(1, Number(promoFormDays) || 30) : 365,
        maxUses,
        expiresAt: promoFormExpiry ? new Date(`${promoFormExpiry}T23:59:59`).toISOString() : null,
        note: promoFormNote.trim() || null,
      });
      setPromoFormCode('');
      setPromoFormNote('');
      setPromoFormExpiry('');
      await loadPromoCodes();
    } catch (err: any) {
      setPromoFormError(err?.message || 'Failed to create promo code.');
    } finally {
      setCreatingPromo(false);
    }
  };

  const handleTogglePromoActive = async (promo: PromoCodeRecord) => {
    setTogglingPromoId(promo.id);
    try {
      await updateAdminPromoCodeApi(promo.id, { isActive: !promo.isActive });
      await loadPromoCodes();
    } catch (err: any) {
      alert(err?.message || 'Failed to update promo status.');
    } finally {
      setTogglingPromoId(null);
    }
  };

  const handleDeletePromo = async (promo: PromoCodeRecord) => {
    if (!window.confirm(`Delete unused promo code "${promo.code}"?`)) return;
    setTogglingPromoId(promo.id);
    try {
      await deleteAdminPromoCodeApi(promo.id);
      await loadPromoCodes();
    } catch (err: any) {
      alert(err?.message || 'Failed to delete promo code.');
    } finally {
      setTogglingPromoId(null);
    }
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const handleRoleChange = async (userId: string, newRole: 'STUDENT' | 'TEACHER' | 'ADMIN') => {
    const confirmMsg = `Are you sure you want to change this user's role to ${newRole}?`;
    if (!window.confirm(confirmMsg)) return;

    setUpdatingUserId(userId);
    try {
      await updateUserRoleApi(userId, newRole);
      await loadUsers();
    } catch (err: any) {
      alert(err.message || 'Failed to change role');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const utmCampaignStats = React.useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        source: string;
        medium: string;
        campaign: string;
        signups: number;
        purchases: number;
        revenue: number;
      }
    >();
    const getOrInit = (src?: string | null, med?: string | null, cmp?: string | null) => {
      const source = (src || '').trim() || '(direct / none)';
      const medium = (med || '').trim() || '-';
      const campaign = (cmp || '').trim() || '-';
      const key = `${source}||${medium}||${campaign}`;
      let row = map.get(key);
      if (!row) {
        row = { key, source, medium, campaign, signups: 0, purchases: 0, revenue: 0 };
        map.set(key, row);
      }
      return row;
    };

    for (const u of usersList) {
      if (u.utmSource || u.utmMedium || u.utmCampaign) {
        getOrInit(u.utmSource, u.utmMedium, u.utmCampaign).signups += 1;
      }
    }
    for (const p of payments) {
      if (p.status !== 'VERIFIED') continue;
      const src = p.utmSource || p.user?.utmSource;
      const med = p.utmMedium || p.user?.utmMedium;
      const cmp = p.utmCampaign || p.user?.utmCampaign;
      if (src || med || cmp) {
        const row = getOrInit(src, med, cmp);
        row.purchases += 1;
        row.revenue += p.amount || 0;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.purchases - a.purchases || b.signups - a.signups);
  }, [usersList, payments]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span>Checking administrator access...</span>
        </div>
      </div>
    );
  }

  if (!isMasterAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-slate-200 shadow-xl text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">Access Restricted</h2>
          <p className="text-xs text-slate-500">
            This dashboard is reserved strictly for Platform Administrators.
          </p>
          <button
            onClick={() => navigate('/')}
            className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl text-xs hover:bg-slate-800 transition-all"
          >
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  const filteredPayments = payments.filter((p) => {
    if (filterStatus !== 'ALL' && p.status !== filterStatus) return false;
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      (p.utrNumber || '').toLowerCase().includes(term) ||
      (p.user?.name || '').toLowerCase().includes(term) ||
      (p.user?.email || '').toLowerCase().includes(term) ||
      (p.planName || '').toLowerCase().includes(term)
    );
  });

  const filteredUsers = usersList.filter((u) => {
    if (!userSearchTerm) return true;
    const term = userSearchTerm.toLowerCase();
    return (
      (u.name || '').toLowerCase().includes(term) ||
      (u.email || '').toLowerCase().includes(term) ||
      (u.role || '').toLowerCase().includes(term)
    );
  });

  const studentCount = usersList.filter((u) => u.role === 'STUDENT').length;
  const teacherCount = usersList.filter((u) => u.role === 'TEACHER').length;
  const adminCount = usersList.filter((u) => u.role === 'ADMIN').length;

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button
                onClick={() => navigate('/report-cards')}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
              <span className="text-slate-300">•</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-purple-100 text-purple-700">
                Master Admin Portal
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <ShieldCheck className="w-7 h-7 text-indigo-600" />
              Abhiyantra Administration Console
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Logged in as <strong className="text-slate-800 font-mono">{user?.email || 'harshsaini0912@gmail.com'}</strong> (Platform Admin)
            </p>
          </div>

          {/* Primary Nav Switcher (Responsive Flex across Mobile, Tablet, Desktop) */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 bg-white p-1.5 rounded-xl border border-slate-200 shadow-xs w-full lg:w-auto">
            <button
              onClick={() => setActiveTab('PAYMENTS')}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'PAYMENTS'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <IndianRupee className="w-3.5 h-3.5 shrink-0" />
              <span>Payments ({payments.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('PRICING')}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'PRICING'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <BadgePercent className="w-3.5 h-3.5 shrink-0" />
              <span>Pricing ({planConfigs.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('USERS')}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'USERS'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Users ({usersList.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('CAMPAIGNS')}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'CAMPAIGNS'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span>UTM ({utmCampaignStats.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('PROMO')}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'PROMO'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span>Promo ({promoCodes.length})</span>
            </button>
            <button
              onClick={() => {
                if (activeTab === 'PAYMENTS') loadPayments();
                else if (activeTab === 'PRICING') loadPlanConfigs();
                else if (activeTab === 'USERS') loadUsers();
                else if (activeTab === 'PROMO') loadPromoCodes();
                else {
                  loadPayments();
                  loadUsers();
                }
              }}
              disabled={loading || loadingUsers || loadingPlans || isSyncing}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
              title="Refresh local database records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingUsers || loadingPlans ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={handleSyncRazorpay}
              disabled={isSyncing}
              className="px-3 py-1.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 text-white font-bold rounded-lg text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              title="Pull captured transactions from Razorpay and auto-verify user accounts"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Razorpay'}</span>
            </button>
          </div>
        </div>

        {/* ═══════════ TAB 2: COURSE & PLAN PRICING MANAGEMENT ═══════════ */}
        {activeTab === 'PRICING' && (
          <div className="space-y-5 animate-in fade-in duration-150">
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-amber-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                    <BadgePercent className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Live Course &amp; Pass Pricing Manager</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Edit MRP, Discount %, Final Price, Offer Badge &amp; Validity for every course/pass. Changes update Store, Home Banner, Pricing Page &amp; Razorpay Checkout instantly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadPlanConfigs}
                  disabled={loadingPlans}
                  className="self-start sm:self-center px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingPlans ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={planSearchTerm}
                    onChange={(e) => setPlanSearchTerm(e.target.value)}
                    placeholder="Search course/pass name, ID or category..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                  {['ALL', 'All-Access', 'GATE', 'JEE Mains & Adv', 'Class 10 & 12 Boards', 'IIT JAM', 'Skill Courses'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPlanCategoryFilter(cat)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                        planCategoryFilter === cat
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat === 'ALL' ? 'All Courses' : cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loadingPlans && planConfigs.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 py-14 text-center text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-amber-600" />
                <span className="text-sm font-medium">Loading live course pricing...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {planConfigs
                  .filter((p) => {
                    if (planCategoryFilter !== 'ALL' && p.category !== planCategoryFilter) return false;
                    if (!planSearchTerm.trim()) return true;
                    const q = planSearchTerm.toLowerCase();
                    return (
                      p.name.toLowerCase().includes(q) ||
                      p.id.toLowerCase().includes(q) ||
                      p.category.toLowerCase().includes(q)
                    );
                  })
                  .map((plan) => {
                    const draft = planDrafts[plan.id] || {
                      name: plan.name,
                      originalPrice: plan.originalPrice,
                      discountPercent: plan.discountPercent,
                      price: plan.price,
                      discountBadge: plan.discountBadge,
                      durationDays: plan.durationDays,
                      popular: Boolean(plan.popular),
                    };
                    const isDirty =
                      draft.name !== plan.name ||
                      draft.originalPrice !== plan.originalPrice ||
                      draft.price !== plan.price ||
                      draft.discountBadge !== plan.discountBadge ||
                      draft.durationDays !== plan.durationDays ||
                      draft.popular !== Boolean(plan.popular);
                    const isSaving = savingPlanId === plan.id;
                    const justSaved = savedPlanId === plan.id;
                    const fb = planFeedback[plan.id];
                    const savings = Math.max(0, draft.originalPrice - draft.price);

                    return (
                      <div
                        key={plan.id}
                        className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs space-y-4 transition-all ${
                          isDirty
                            ? 'border-amber-400 ring-2 ring-amber-100'
                            : plan.isCustomized
                            ? 'border-indigo-200'
                            : 'border-slate-200'
                        }`}
                      >
                        {/* Card Header */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider">
                                {plan.category}
                              </span>
                              {plan.isCustomized ? (
                                <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[10px] font-black uppercase tracking-wider">
                                  Custom Override
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                  Default
                                </span>
                              )}
                              {isDirty && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">
                                  Unsaved
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono text-slate-400 break-all">{plan.id}</p>
                          </div>

                          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer shrink-0 select-none">
                            <input
                              type="checkbox"
                              checked={draft.popular}
                              onChange={(e) =>
                                setPlanDrafts((prev) => ({
                                  ...prev,
                                  [plan.id]: { ...draft, popular: e.target.checked },
                                }))
                              }
                              className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600"
                            />
                            <span>Highlight Popular</span>
                          </label>
                        </div>

                        {/* Plan Title */}
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                            Course / Pass Title
                          </label>
                          <input
                            type="text"
                            value={draft.name}
                            maxLength={140}
                            onChange={(e) =>
                              setPlanDrafts((prev) => ({
                                ...prev,
                                [plan.id]: { ...draft, name: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                          />
                        </div>

                        {/* Responsive 3-Column Math Grid: MRP | Discount % | Final Price */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                              MRP (₹)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">₹</span>
                              <input
                                type="number"
                                min={1}
                                max={1000000}
                                value={draft.originalPrice}
                                onChange={(e) => handlePlanMrpChange(plan.id, e.target.value)}
                                className="w-full pl-7 pr-2.5 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 focus:outline-none focus:border-amber-500"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                              Discount (%)
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={0}
                                max={99}
                                value={draft.discountPercent}
                                onChange={(e) => handlePlanDiscountChange(plan.id, e.target.value)}
                                className="w-full pl-3 pr-7 py-2 rounded-xl border border-amber-200 bg-amber-50/40 text-sm font-black text-amber-700 focus:outline-none focus:border-amber-500"
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-amber-600">%</span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                              Final Price (₹)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-emerald-600">₹</span>
                              <input
                                type="number"
                                min={1}
                                max={1000000}
                                value={draft.price}
                                onChange={(e) => handlePlanPriceChange(plan.id, e.target.value)}
                                className="w-full pl-7 pr-2.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50/40 text-sm font-black text-emerald-800 focus:outline-none focus:border-emerald-500"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Offer Badge & Validity Days */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                              Offer Badge Text
                            </label>
                            <input
                              type="text"
                              value={draft.discountBadge}
                              maxLength={60}
                              onChange={(e) =>
                                setPlanDrafts((prev) => ({
                                  ...prev,
                                  [plan.id]: { ...draft, discountBadge: e.target.value },
                                }))
                              }
                              placeholder="e.g. 80% OFF · Best Value"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-amber-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                              Validity (Days)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={3650}
                              value={draft.durationDays || ''}
                              onChange={(e) =>
                                setPlanDrafts((prev) => ({
                                  ...prev,
                                  [plan.id]: {
                                    ...draft,
                                    durationDays:
                                      e.target.value === ''
                                        ? 0
                                        : Math.max(0, Math.min(3650, Math.round(Number(e.target.value) || 0))),
                                  },
                                }))
                              }
                              onBlur={() =>
                                setPlanDrafts((prev) => {
                                  const cur = prev[plan.id];
                                  if (!cur || cur.durationDays >= 1) return prev;
                                  return { ...prev, [plan.id]: { ...cur, durationDays: 365 } };
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-amber-500"
                            />
                          </div>
                        </div>

                        {/* Live Preview Strip */}
                        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Preview:</span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px]">
                              {draft.discountBadge || `${draft.discountPercent}% OFF`}
                            </span>
                            <span className="text-base font-black text-slate-900">₹{draft.price.toLocaleString('en-IN')}</span>
                            {draft.originalPrice > draft.price && (
                              <span className="text-xs text-slate-400 line-through font-semibold">
                                ₹{draft.originalPrice.toLocaleString('en-IN')}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-bold text-emerald-700">
                            Save ₹{savings.toLocaleString('en-IN')} ({draft.discountPercent}% OFF) · {draft.durationDays}d
                          </span>
                        </div>

                        {fb && (
                          <div
                            className={`text-xs font-semibold px-3 py-2 rounded-xl border ${
                              fb.type === 'err'
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            }`}
                          >
                            {fb.msg}
                          </div>
                        )}

                        {/* Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            disabled={isSaving || !plan.isCustomized}
                            onClick={() => handleResetPlanPricing(plan.id)}
                            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-600 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
                            title={`Default: ₹${plan.defaults.price} (MRP ₹${plan.defaults.originalPrice})`}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset (₹{plan.defaults.price})</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSaving || (!isDirty && plan.isCustomized && !justSaved)}
                            onClick={() => handleSavePlanPricing(plan.id)}
                            className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              justSaved
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-900 hover:bg-amber-600 text-white'
                            }`}
                          >
                            {isSaving ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Saving...</span>
                              </>
                            ) : justSaved ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Saved Live!</span>
                              </>
                            ) : (
                              <>
                                <Save className="w-3.5 h-3.5" />
                                <span>Save Pricing</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* ═══════════ TAB 1: PAYMENTS ═══════════ */}
        {activeTab === 'PAYMENTS' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Stats Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
                <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                  <span>Total Revenue</span>
                  <IndianRupee className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-slate-900">₹{stats.revenue.toLocaleString('en-IN')}</div>
                <div className="text-[11px] text-emerald-600 font-medium">Direct Razorpay Collections</div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
                <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                  <span>Verified Subscriptions</span>
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-slate-900">{stats.verified}</div>
                <div className="text-[11px] text-slate-500 font-medium">{stats.total} Total Orders Logged</div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
                <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                  <span>Payment Gateway</span>
                  <ShieldCheck className="w-4 h-4 text-purple-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-slate-900">Razorpay Live</div>
                <div className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                  100% Automated Instant Verification
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by student name, email, or payment ID..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl text-xs font-medium text-slate-800 transition-all"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {(['ALL', 'VERIFIED'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setFilterStatus(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      filterStatus === st
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st === 'ALL' ? 'All Records' : 'Verified Only'}
                  </button>
                ))}
              </div>
            </div>

            {/* Table of Transactions */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {loading ? (
                <div className="text-center py-16 text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  <span>Loading payment records...</span>
                </div>
              ) : filteredPayments.length === 0 ? (
                <div className="text-center py-16 px-4 space-y-2">
                  <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Search className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-700">No payment records found</p>
                  <p className="text-xs text-slate-500">No payments matched your current filter or search criteria.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Student</th>
                        <th className="py-3 px-4">Plan & Amount</th>
                        <th className="py-3 px-4">Payment ID</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPayments.map((p) => {
                        return (
                          <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                            {/* Student Info */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2.5">
                                {p.user?.avatarUrl ? (
                                  <img src={p.user.avatarUrl} alt="" className="w-8 h-8 rounded-full border border-slate-200 object-cover" />
                                ) : (
                                  <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs">
                                    {(p.user?.name || 'S')[0].toUpperCase()}
                                  </div>
                                )}
                                <div>
                                  <p className="font-bold text-slate-900">{p.user?.name || 'Student'}</p>
                                  <p className="text-[11px] text-slate-500">{p.user?.email || 'N/A'}</p>
                                  {(p.utmSource || p.user?.utmSource) && (
                                    <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                                      {p.utmSource || p.user?.utmSource}
                                      {p.utmMedium || p.user?.utmMedium ? ` / ${p.utmMedium || p.user?.utmMedium}` : ''}
                                      {p.utmCampaign || p.user?.utmCampaign ? ` (${p.utmCampaign || p.user?.utmCampaign})` : ''}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Plan & Amount */}
                            <td className="py-3.5 px-4">
                              <p className="font-bold text-slate-900">₹{Number(p.amount ?? 0).toFixed(2)}</p>
                              <p className="text-[11px] text-slate-500 truncate max-w-[150px]">{p.planName}</p>
                            </td>

                            {/* Payment ID */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 bg-slate-100 px-2 py-1 rounded-md w-fit">
                                <span>{p.utrNumber}</span>
                                <button
                                  onClick={() => handleCopyId(p.utrNumber)}
                                  className="text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                                  title="Copy Payment ID"
                                >
                                  {copiedId === p.utrNumber ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                              {p.adminNote && <p className="text-[10px] text-slate-400 mt-0.5">{p.adminNote}</p>}
                            </td>

                            {/* Date */}
                            <td className="py-3.5 px-4 text-slate-500">
                              {new Date(p.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>

                            {/* Status */}
                            <td className="py-3.5 px-4">
                              {p.status === 'VERIFIED' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  Verified
                                </span>
                              ) : p.status === 'REJECTED' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                                  <XCircle className="w-3 h-3 text-rose-600" />
                                  Rejected
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 animate-pulse">
                                  <Clock className="w-3 h-3 text-amber-600" />
                                  Pending
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════ TAB 2: USERS & ROLES ═══════════ */}
        {activeTab === 'USERS' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* User Roles Stats Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
                <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                  <span>Enrolled Students</span>
                  <GraduationCap className="w-4 h-4 text-blue-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-slate-900">{studentCount}</div>
                <div className="text-[11px] text-slate-500 font-medium">Standard test-takers</div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
                <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                  <span>Faculty & Teachers</span>
                  <Users className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-indigo-700">{teacherCount}</div>
                <div className="text-[11px] text-slate-500 font-medium">Test builders & examiners</div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
                <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                  <span>Platform Admins</span>
                  <ShieldCheck className="w-4 h-4 text-purple-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-purple-700">{adminCount}</div>
                <div className="text-[11px] text-purple-600 font-medium">Full platform privileges</div>
              </div>
            </div>

            {/* User Search Bar */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search user by name, email, or role..."
                  value={userSearchTerm}
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 focus:outline-none rounded-xl text-xs font-medium text-slate-800 transition-all"
                />
              </div>
            </div>

            {/* Users Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {loadingUsers ? (
                <div className="text-center py-16 text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  <span>Loading user directory...</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-16 px-4 space-y-2">
                  <p className="text-sm font-bold text-slate-700">No users found</p>
                  <p className="text-xs text-slate-500">No users matched your search.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">User</th>
                        <th className="py-3 px-4">Current Role</th>
                        <th className="py-3 px-4">Pass Status</th>
                        <th className="py-3 px-4">Tests Attempted</th>
                        <th className="py-3 px-4">Joined Date</th>
                        <th className="py-3 px-4 text-right">Assign Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredUsers.map((u) => {
                        const isUpdating = updatingUserId === u.id;
                        const isPrimaryAdmin = (u.email || '').toLowerCase().trim() === 'harshsaini0912@gmail.com';

                        return (
                          <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                            {/* User details */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2.5">
                                {u.avatarUrl ? (
                                  <img src={u.avatarUrl} alt="" className="w-8 h-8 rounded-full border border-slate-200 object-cover" />
                                ) : (
                                  <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 font-bold flex items-center justify-center text-xs">
                                    {(u.name || 'U').trim()[0]?.toUpperCase() || 'U'}
                                  </div>
                                )}
                                <div>
                                  <p className="font-bold text-slate-900 flex items-center gap-1.5">
                                    {u.name}
                                    {isPrimaryAdmin && (
                                      <span className="text-[9px] bg-purple-100 text-purple-800 font-black px-1.5 py-0.2 rounded">
                                        MASTER
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-mono">{u.email}</p>
                                  {u.utmSource && (
                                    <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                                      UTM: {u.utmSource}{u.utmMedium ? ` / ${u.utmMedium}` : ''}{u.utmCampaign ? ` · ${u.utmCampaign}` : ''}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Current Role Badge */}
                            <td className="py-3.5 px-4">
                              {u.role === 'ADMIN' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-purple-100 text-purple-800 border border-purple-200">
                                  <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                                  ADMIN
                                </span>
                              ) : u.role === 'TEACHER' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-blue-100 text-blue-800 border border-blue-200">
                                  <Users className="w-3.5 h-3.5 text-blue-600" />
                                  TEACHER
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                                  <GraduationCap className="w-3.5 h-3.5 text-slate-500" />
                                  STUDENT
                                </span>
                              )}
                            </td>

                            {/* Subscription Status */}
                            <td className="py-3.5 px-4">
                              {u.isSubscribed ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800">
                                  <Sparkles className="w-3 h-3 text-emerald-600" />
                                  PRO ACTIVE
                                </span>
                              ) : (
                                <span className="text-slate-400 font-medium">Free Tier</span>
                              )}
                            </td>

                            {/* Tests Attempted */}
                            <td className="py-3.5 px-4 font-bold text-slate-800">
                              {u._count?.reportCards ?? 0} tests
                            </td>

                            {/* Joined Date */}
                            <td className="py-3.5 px-4 text-slate-500">
                              {new Date(u.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </td>

                            {/* Assign Role Controls */}
                            <td className="py-3.5 px-4 text-right">
                              {isPrimaryAdmin ? (
                                <span className="text-[11px] text-slate-400 italic">Primary Admin</span>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <select
                                    value={u.role}
                                    disabled={isUpdating}
                                    onChange={(e) =>
                                      handleRoleChange(u.id, e.target.value as 'STUDENT' | 'TEACHER' | 'ADMIN')
                                    }
                                    className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-600 cursor-pointer"
                                  >
                                    <option value="STUDENT">Student</option>
                                    <option value="TEACHER">Teacher</option>
                                    <option value="ADMIN">Admin</option>
                                  </select>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
        {/* ═══════════ TAB 4: PROMO CODES & TRIAL TRACKING ═══════════ */}
        {activeTab === 'PROMO' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Create Promo Code Card */}
            <form onSubmit={handleCreatePromoCode} className="bg-white p-5 rounded-2xl border border-emerald-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <Tag className="w-4 h-4 text-emerald-600" />
                    Create Promo Code (Discount Coupon or Free Subscription)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Create either a percentage discount coupon (e.g. 10% / 20% OFF) or a free trial / 1-year (365d) full pass.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateRandomCode}
                  className="self-start sm:self-center px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  Auto-Generate Code
                </button>
              </div>

              {/* Promo Type Switcher */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPromoFormType('FREE_ACCESS');
                    if (promoFormPlan === 'ALL') setPromoFormPlan('complete-pro-pass');
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    promoFormType === 'FREE_ACCESS'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Free Subscription (Trial / 1-Year Free)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPromoFormType('DISCOUNT_PERCENT');
                    setPromoFormPlan('ALL');
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    promoFormType === 'DISCOUNT_PERCENT'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  % Discount Coupon (e.g. 10% / 20% OFF)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Promo Code *</label>
                  <input
                    type="text"
                    value={promoFormCode}
                    onChange={(e) => setPromoFormCode(e.target.value.toUpperCase())}
                    placeholder={promoFormType === 'DISCOUNT_PERCENT' ? 'e.g. SAVE20' : 'e.g. AMAN1YEAR'}
                    maxLength={32}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold uppercase focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Target Pass *</label>
                  <select
                    value={promoFormPlan}
                    onChange={(e) => setPromoFormPlan(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold bg-white focus:outline-none focus:border-emerald-500"
                  >
                    {promoFormType === 'DISCOUNT_PERCENT' && (
                      <option value="ALL">All Exam Passes (Any Pass at Checkout)</option>
                    )}
                    {(promoPlans.length > 0
                      ? promoPlans
                      : [
                          { id: 'complete-pro-pass', name: 'All-Access Complete Pro Pass (All Exams)', price: 499 },
                          { id: 'gate-complete-pass', name: 'GATE CSE & DA Complete Mock Test Series', price: 299 },
                          { id: 'jee-complete-pass', name: 'JEE Main + Advanced Complete Mock Series', price: 299 },
                          { id: 'class-12-pcm-pass', name: 'Class 12 PCM Board + CUET Test Series', price: 199 },
                          { id: 'class-10-pass', name: 'Class 10 Board Foundation Test Series', price: 149 },
                          { id: 'jam-complete-pass', name: 'IIT JAM Test Series Pass (Tests Only)', price: 99 },
                          { id: 'jam-lectures-combo-pass', name: 'IIT JAM Complete Combo (Lectures + Tests)', price: 299 },
                          { id: 'gate-rank-push-pass', name: 'GATE DA Rank Push Series (81 Topic Tests)', price: 129 },
                        ]
                    ).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (₹{p.price})
                      </option>
                    ))}
                  </select>
                </div>

                {promoFormType === 'FREE_ACCESS' ? (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Free Access Duration (Days) *</label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={promoFormDays}
                        onChange={(e) => setPromoFormDays(Number(e.target.value))}
                        className="w-20 px-2.5 py-2 rounded-xl border border-slate-300 font-bold focus:outline-none focus:border-emerald-500"
                      />
                      {[
                        { d: 14, label: '14d' },
                        { d: 30, label: '30d' },
                        { d: 90, label: '90d' },
                        { d: 365, label: '1 Yr (365d)' },
                      ].map((opt) => (
                        <button
                          key={opt.d}
                          type="button"
                          onClick={() => setPromoFormDays(opt.d)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            promoFormDays === opt.d
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Discount Percentage (% OFF) *</label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={promoFormDiscountPct}
                        onChange={(e) => setPromoFormDiscountPct(Number(e.target.value))}
                        className="w-20 px-2.5 py-2 rounded-xl border border-slate-300 font-bold focus:outline-none focus:border-indigo-500"
                      />
                      {[10, 20, 30, 50].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setPromoFormDiscountPct(pct)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            promoFormDiscountPct === pct
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Redemption Limit *</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={promoFormLimitMode}
                      onChange={(e) => setPromoFormLimitMode(e.target.value as 'SINGLE' | 'LIMITED')}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 font-semibold bg-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="SINGLE">Single-Use (1 student)</option>
                      <option value="LIMITED">Limited Uses (N students)</option>
                    </select>
                    {promoFormLimitMode === 'LIMITED' && (
                      <input
                        type="number"
                        min={2}
                        max={100000}
                        value={promoFormMaxUses}
                        onChange={(e) => setPromoFormMaxUses(Number(e.target.value))}
                        className="w-24 px-3 py-2 rounded-xl border border-slate-300 font-bold focus:outline-none focus:border-emerald-500"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Code Expiry Date (Optional)</label>
                  <input
                    type="date"
                    value={promoFormExpiry}
                    onChange={(e) => setPromoFormExpiry(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Admin Note (Optional)</label>
                  <input
                    type="text"
                    value={promoFormNote}
                    onChange={(e) => setPromoFormNote(e.target.value)}
                    placeholder="e.g. Aman sir special batch"
                    maxLength={160}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {promoFormError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {promoFormError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creatingPromo}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-2 transition cursor-pointer"
                >
                  {creatingPromo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  <span>Create Promo Code</span>
                </button>
              </div>
            </form>

            {/* Generated Promo Codes Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  All Promo Codes ({promoCodes.length})
                </h3>
              </div>
              {loadingPromos ? (
                <div className="text-center py-10 text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  <span className="text-xs">Loading promo codes...</span>
                </div>
              ) : promoCodes.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-500">
                  No promo codes created yet. Create one above for trial or scholarship distribution.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Code</th>
                        <th className="py-3 px-4">Target Pass</th>
                        <th className="py-3 px-4">Benefit</th>
                        <th className="py-3 px-4">Usage</th>
                        <th className="py-3 px-4">Code Expiry</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {promoCodes.map((pc) => {
                        const isExpired = Boolean(pc.expiresAt && new Date(pc.expiresAt).getTime() <= Date.now());
                        const isExhausted = pc.usedCount >= pc.maxUses;
                        const planLabel =
                          pc.targetPlanId === 'ALL'
                            ? 'All Exam Passes'
                            : promoPlans.find((p) => p.id === pc.targetPlanId)?.name || pc.targetPlanId;
                        const isDiscount = pc.promoType === 'DISCOUNT_PERCENT' && pc.discountPercent;
                        return (
                          <tr key={pc.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-black text-slate-900">{pc.code}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyId(pc.code)}
                                  className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                  title="Copy code"
                                >
                                  {copiedId === pc.code ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                              {pc.note && <p className="text-[11px] text-slate-400 mt-0.5">{pc.note}</p>}
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-800">{planLabel}</td>
                            <td className="py-3 px-4">
                              {isDiscount ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  {pc.discountPercent}% OFF
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  {pc.durationDays === 365 ? '1 Year Free (365d)' : `${pc.durationDays}d Free`}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono font-bold">
                              {pc.usedCount} / {pc.maxUses}
                            </td>
                            <td className="py-3 px-4 text-[11px]">
                              {pc.expiresAt ? new Date(pc.expiresAt).toLocaleDateString('en-IN') : 'No Expiry'}
                            </td>
                            <td className="py-3 px-4">
                              {!pc.isActive ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200">
                                  Paused
                                </span>
                              ) : isExpired ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                                  Expired
                                </span>
                              ) : isExhausted ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
                                  Maxed Out
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Active
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={togglingPromoId === pc.id}
                                  onClick={() => handleTogglePromoActive(pc)}
                                  className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                  title={pc.isActive ? 'Pause promo code' : 'Activate promo code'}
                                >
                                  <Power className="w-3 h-3" />
                                  <span>{pc.isActive ? 'Pause' : 'Enable'}</span>
                                </button>
                                {pc.usedCount === 0 && (
                                  <button
                                    type="button"
                                    disabled={togglingPromoId === pc.id}
                                    onClick={() => handleDeletePromo(pc)}
                                    className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    title="Delete unused code"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Student Redemptions Tracking Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Student Promo Redemptions ({promoRedemptions.length})
                </h3>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={promoSearchTerm}
                    onChange={(e) => setPromoSearchTerm(e.target.value)}
                    placeholder="Search student, email or code..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              {promoRedemptions.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-500">
                  No students have redeemed a promo code yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Student</th>
                        <th className="py-3 px-4">Signed Up</th>
                        <th className="py-3 px-4">Code Used</th>
                        <th className="py-3 px-4">Unlocked Pass</th>
                        <th className="py-3 px-4">Redeemed On</th>
                        <th className="py-3 px-4">Pass Expires</th>
                        <th className="py-3 px-4">Access Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {promoRedemptions
                        .filter((r) => {
                          if (!promoSearchTerm.trim()) return true;
                          const q = promoSearchTerm.trim().toLowerCase();
                          return (
                            (r.user?.name || '').toLowerCase().includes(q) ||
                            (r.user?.email || '').toLowerCase().includes(q) ||
                            (r.promoCode?.code || '').toLowerCase().includes(q)
                          );
                        })
                        .map((r) => {
                          const isPassActive = new Date(r.grantedUntil).getTime() > Date.now();
                          const planLabel = promoPlans.find((p) => p.id === r.targetPlanId)?.name || r.targetPlanId;
                          return (
                            <tr key={r.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4">
                                <p className="font-bold text-slate-900">{r.user.name}</p>
                                <p className="text-[11px] font-mono text-slate-500">{r.user.email}</p>
                              </td>
                              <td className="py-3 px-4 text-[11px]">
                                {new Date(r.user.createdAt).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </td>
                              <td className="py-3 px-4 font-mono font-black text-indigo-700">{r.promoCode.code}</td>
                              <td className="py-3 px-4 font-semibold text-slate-800">
                                {planLabel}{' '}
                                {r.promoType === 'DISCOUNT_PERCENT'
                                  ? `(${r.discountPercent}% OFF · Paid ₹${r.paidAmountInr ?? 0})`
                                  : `(${r.durationDays}d Free)`}
                              </td>
                              <td className="py-3 px-4 text-[11px]">
                                {new Date(r.redeemedAt).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </td>
                              <td className="py-3 px-4 text-[11px] font-semibold">
                                {new Date(r.grantedUntil).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                    isPassActive
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {isPassActive ? 'Active' : 'Expired'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════ TAB 3: UTM CAMPAIGN ATTRIBUTION ═══════════ */}
        {activeTab === 'CAMPAIGNS' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="bg-white p-5 rounded-2xl border border-indigo-200 shadow-sm space-y-3">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-indigo-600" />
                Ready-to-Use Ad &amp; Reel UTM Offer Links
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {[
                  {
                    label: 'Instagram Reel / Bio Link',
                    url: 'https://abhiyantra.in/offer?utm_source=instagram&utm_medium=reel&utm_campaign=allaccess_499',
                  },
                  {
                    label: 'YouTube Video / Shorts Link',
                    url: 'https://abhiyantra.in/offer?utm_source=youtube&utm_medium=video&utm_campaign=allaccess_499',
                  },
                ].map((linkItem) => (
                  <div key={linkItem.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800">{linkItem.label}</p>
                      <p className="text-[11px] font-mono text-indigo-700 truncate">{linkItem.url}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyId(linkItem.url)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-indigo-500 text-xs font-bold text-slate-700 shrink-0 cursor-pointer"
                    >
                      {copiedId === linkItem.url ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {loadingUsers || loading ? (
                <div className="text-center py-14 text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  <span>Loading campaign attribution...</span>
                </div>
              ) : utmCampaignStats.length === 0 ? (
                <div className="text-center py-14 px-4 space-y-1.5">
                  <p className="text-sm font-bold text-slate-700">No UTM signups or purchases recorded yet</p>
                  <p className="text-xs text-slate-500">
                    Share links with ?utm_source=...&amp;utm_medium=...&amp;utm_campaign=... to track signups and Razorpay conversions here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Source</th>
                        <th className="py-3 px-4">Medium</th>
                        <th className="py-3 px-4">Campaign</th>
                        <th className="py-3 px-4">Signups</th>
                        <th className="py-3 px-4">Verified Purchases</th>
                        <th className="py-3 px-4">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {utmCampaignStats.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-4 font-bold text-slate-900">{row.source}</td>
                          <td className="py-3.5 px-4 font-medium text-slate-700">{row.medium}</td>
                          <td className="py-3.5 px-4 font-mono text-indigo-700">{row.campaign}</td>
                          <td className="py-3.5 px-4 font-bold text-slate-800">{row.signups}</td>
                          <td className="py-3.5 px-4 font-bold text-emerald-700">{row.purchases}</td>
                          <td className="py-3.5 px-4 font-black text-slate-900">₹{row.revenue.toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPaymentsPage;
