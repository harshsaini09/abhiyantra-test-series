import { useEffect, useState } from 'react';
import { fetchPricingPlansApi } from './api';
import type { PricingPlan } from '../types';

export const DEFAULT_PLAN_MAP: Record<string, PricingPlan> = {
  'complete-pro-pass': {
    id: 'complete-pro-pass',
    name: 'All-Access Complete Pro Pass (All Exams)',
    price: 499,
    originalPrice: 1499,
    discountBadge: '80% OFF · Best Value',
    durationDays: 365,
    popular: true,
    features: [],
  },
  'gate-rank-push-pass': {
    id: 'gate-rank-push-pass',
    name: 'GATE DA Rank Push Series (81 Topic Tests)',
    price: 129,
    originalPrice: 999,
    discountBadge: '87% OFF · Separate Pack',
    durationDays: 365,
    popular: true,
    features: [],
  },
  'gate-complete-pass': {
    id: 'gate-complete-pass',
    name: 'GATE CSE & DA Complete Mock Test Series (2026/2027)',
    price: 299,
    originalPrice: 999,
    discountBadge: '70% OFF · Launch Offer',
    durationDays: 365,
    popular: true,
    features: [],
  },
  'jee-complete-pass': {
    id: 'jee-complete-pass',
    name: 'JEE Main + Advanced Complete Mock Series (2026/2027)',
    price: 299,
    originalPrice: 999,
    discountBadge: '70% OFF · NTA + Adv',
    durationDays: 365,
    popular: true,
    features: [],
  },
  'class-12-pcm-pass': {
    id: 'class-12-pcm-pass',
    name: 'Class 12 PCM Board + CUET Test Series',
    price: 199,
    originalPrice: 699,
    discountBadge: '72% OFF · Board Special',
    durationDays: 365,
    popular: false,
    features: [],
  },
  'class-10-pass': {
    id: 'class-10-pass',
    name: 'Class 10 Board Foundation Test Series',
    price: 149,
    originalPrice: 499,
    discountBadge: '70% OFF · Foundation Pack',
    durationDays: 365,
    popular: false,
    features: [],
  },
  'jam-lectures-combo-pass': {
    id: 'jam-lectures-combo-pass',
    name: 'IIT JAM Complete Combo — Video Lectures + Test Series',
    price: 299,
    originalPrice: 1499,
    discountBadge: '80% OFF · Complete Combo',
    durationDays: 365,
    popular: true,
    features: [],
  },
  'jam-complete-pass': {
    id: 'jam-complete-pass',
    name: 'IIT JAM Test Series Pass (Tests Only)',
    price: 99,
    originalPrice: 499,
    discountBadge: '80% OFF · Tests Only',
    durationDays: 365,
    popular: false,
    features: [],
  },
  'skill-python-basic': {
    id: 'skill-python-basic',
    name: 'Python Foundations — Coding Lab & Course',
    price: 299,
    originalPrice: 999,
    discountBadge: '70% OFF · Lifetime Skill Pass',
    durationDays: 365,
    popular: false,
    features: [],
  },
};

export function useLivePlanCatalog() {
  const [planMap, setPlanMap] = useState<Record<string, PricingPlan>>(DEFAULT_PLAN_MAP);

  useEffect(() => {
    let active = true;
    fetchPricingPlansApi('ALL')
      .then((res) => {
        if (!active || !Array.isArray(res?.plans) || res.plans.length === 0) return;
        const next: Record<string, PricingPlan> = { ...DEFAULT_PLAN_MAP };
        for (const p of res.plans) {
          if (p && typeof p.id === 'string') {
            next[p.id] = p as PricingPlan;
          }
        }
        setPlanMap(next);
      })
      .catch(() => {
        // retain defaults cleanly on offline/network error
      });
    return () => {
      active = false;
    };
  }, []);

  const getPlan = (planId: string, fallback?: PricingPlan): PricingPlan => {
    const live = planMap[planId];
    if (live && live.features && live.features.length > 0) return live;
    if (live && fallback) {
      return {
        ...fallback,
        name: live.name,
        price: live.price,
        originalPrice: live.originalPrice,
        discountBadge: live.discountBadge,
        durationDays: live.durationDays,
        popular: live.popular,
      };
    }
    return (
      live ||
      fallback ||
      DEFAULT_PLAN_MAP[planId] || {
        id: planId,
        name: planId,
        price: 299,
        originalPrice: 999,
        discountBadge: '70% OFF',
        durationDays: 365,
        popular: false,
        features: [],
      }
    );
  };

  return { planMap, getPlan };
}
