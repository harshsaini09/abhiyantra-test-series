export type PortalMode = 'HUB' | 'COMPETITIVE' | 'SKILLS' | 'ACADEMICS';

export function resolvePortalFromRoute(
  pathname: string,
  statePortal?: string | null,
  examCategory?: string | null
): PortalMode {
  if (statePortal === 'ACADEMICS') return 'ACADEMICS';
  if (statePortal === 'SKILLS') return 'SKILLS';
  if (statePortal === 'COMPETITIVE') return 'COMPETITIVE';

  if (pathname === '/' || pathname === '' || pathname.startsWith('/announcements') || pathname.startsWith('/settings')) {
    return 'HUB';
  }
  if (pathname.startsWith('/skills')) return 'SKILLS';
  if (pathname.startsWith('/academics') || pathname.startsWith('/school-college')) {
    return 'ACADEMICS';
  }

  // CBT / Report routes keep School & College context when launching an OTHER test
  if (
    (pathname.startsWith('/test') || pathname.startsWith('/report') || pathname.startsWith('/instructions')) &&
    examCategory === 'OTHER'
  ) {
    return 'ACADEMICS';
  }

  return 'COMPETITIVE';
}
