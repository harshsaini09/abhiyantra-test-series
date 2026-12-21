// ============================================================
// localStorage & sessionStorage Persistence Utility
// ============================================================
import type { TestState } from '../types';

const STORAGE_KEY = 'gate-mock-test-state';

function resolveTestStorageKey(testData?: { id?: string | null; title?: string } | null): string {
  const raw = testData?.id || testData?.title || '';
  return raw ? `cbt_sec_${encodeURIComponent(raw)}` : '';
}

export function saveTestState(state: TestState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    // Cross-storage tamper-proof security backup
    const securityKey = resolveTestStorageKey(state.testData);
    if (securityKey) {
      const payload = {
        strikeCount: state.strikeCount || 0,
        sessionId: state.sessionId,
        updatedAt: Date.now(),
      };
      localStorage.setItem(securityKey, JSON.stringify(payload));
      try {
        sessionStorage.setItem(securityKey, JSON.stringify(payload));
      } catch {}
    }
  } catch {
    console.warn('Failed to save test state to localStorage');
  }
}

export function loadTestState(): TestState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TestState;

    // Cross-verify strikes with security backup keys
    const securityKey = resolveTestStorageKey(parsed.testData);
    if (securityKey) {
      let localStrikes = 0;
      let sessionStrikes = 0;
      try {
        const localSec = localStorage.getItem(securityKey);
        if (localSec) localStrikes = JSON.parse(localSec).strikeCount || 0;
      } catch {}
      try {
        const sessionSec = sessionStorage.getItem(securityKey);
        if (sessionSec) sessionStrikes = JSON.parse(sessionSec).strikeCount || 0;
      } catch {}
      parsed.strikeCount = Math.max(parsed.strikeCount || 0, localStrikes, sessionStrikes);
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearTestState(testKeyOrTitle?: string): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    if (testKeyOrTitle) {
      const securityKey = `cbt_sec_${encodeURIComponent(testKeyOrTitle)}`;
      localStorage.removeItem(securityKey);
      try {
        sessionStorage.removeItem(securityKey);
      } catch {}
    }
  } catch {}
}

/** Check if there is an in-progress (non-submitted) test */
export function hasInProgressTest(): boolean {
  const state = loadTestState();
  return state !== null && !state.isSubmitted;
}
