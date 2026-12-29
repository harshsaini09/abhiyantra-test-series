export interface UtmAttribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  landingPath?: string;
  capturedAt?: number;
}

const UTM_STORAGE_KEY = 'abhiyantra_utm_attribution';
const UTM_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function sanitizeUtmPart(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().slice(0, 100);
  return trimmed ? trimmed : undefined;
}

/**
 * Capture UTM tracking parameters from the current URL query string and persist
 * for 30 days so signups and purchases carry attribution.
 */
export function captureUtmFromUrl(search: string, pathname?: string): UtmAttribution | null {
  try {
    const params = new URLSearchParams(search || '');
    const utmSource = sanitizeUtmPart(params.get('utm_source') || params.get('ref'));
    const utmMedium = sanitizeUtmPart(params.get('utm_medium'));
    const utmCampaign = sanitizeUtmPart(params.get('utm_campaign'));
    if (!utmSource && !utmMedium && !utmCampaign) return null;

    const payload: UtmAttribution = {
      ...(utmSource ? { utmSource } : {}),
      ...(utmMedium ? { utmMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
      ...(pathname ? { landingPath: pathname.slice(0, 120) } : {}),
      capturedAt: Date.now(),
    };
    localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

/** Read stored UTM attribution if still within the 30-day attribution window. */
export function getStoredUtm(): { utmSource?: string; utmMedium?: string; utmCampaign?: string } | null {
  try {
    const raw = localStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UtmAttribution;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.capturedAt && Date.now() - parsed.capturedAt > UTM_TTL_MS) {
      localStorage.removeItem(UTM_STORAGE_KEY);
      return null;
    }
    const utmSource = sanitizeUtmPart(parsed.utmSource);
    const utmMedium = sanitizeUtmPart(parsed.utmMedium);
    const utmCampaign = sanitizeUtmPart(parsed.utmCampaign);
    if (!utmSource && !utmMedium && !utmCampaign) return null;
    return {
      ...(utmSource ? { utmSource } : {}),
      ...(utmMedium ? { utmMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
    };
  } catch {
    return null;
  }
}
