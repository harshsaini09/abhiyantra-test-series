// ============================================================
// localStorage & sessionStorage Persistence Utility
// ============================================================
import type { TestState } from '../types';

const STORAGE_KEY = 'gate-mock-test-state';

export function saveTestState(state: TestState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    // Cross-storage tamper-proof security backup
    if (state.testData?.title) {
      const securityKey = `cbt_sec_${encodeURIComponent(state.testData.title)}`;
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
    if (parsed.testData?.title) {
      const securityKey = `cbt_sec_${encodeURIComponent(parsed.testData.title)}`;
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

export function clearTestState(testTitle?: string): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    if (testTitle) {
      const securityKey = `cbt_sec_${encodeURIComponent(testTitle)}`;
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
