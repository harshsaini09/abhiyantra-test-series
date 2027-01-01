import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { AuthenticatedRequest, requireTeacherOrAdmin, verifyUserToken } from './auth.js';
import { clearOfficialTestsCache } from './testSeries.js';

const router = Router();

export const ALLOWED_REEL_EXAMS = new Set([
  'JEE_MAIN',
  'JEE_ADVANCED',
  'GATE',
  'IIT_JAM',
  'CLASS_12',
  'CLASS_10',
]);

export function extractYoutubeVideoId(rawInput?: string | null): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  const patterns = [
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/i,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/i,
    /(?:youtube\.com\/watch\?[^#\s]*v=)([a-zA-Z0-9_-]{11})/i,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/i,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/i,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1]) return m[1];
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const vParam = url.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
  } catch {
    // ignore URL parse error
  }
  return null;
}

export function slugifyReelText(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || `pyq-reel-${Date.now().toString(36)}`;
}

async function ensureUniqueSlug(desired: string, excludeId?: string): Promise<string> {
  if (!prisma) return desired;
  const base = slugifyReelText(desired);
  let candidate = base;
  let counter = 2;
  while (counter <= 50) {
    const existing = await prisma.pyqReel.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${base.slice(0, 58)}-${counter}`;
    counter++;
  }
  return `${base.slice(0, 52)}-${Date.now().toString(36)}`;
}

function getExamFilterClause(rawExam?: string | null): Record<string, any> {
  const key = String(rawExam || 'ALL').trim().toUpperCase();
  if (!key || key === 'ALL' || key === 'SAB') return {};
  if (key === 'JEE' || key === 'JEE_MAINS') {
    return { exam: { in: ['JEE_MAIN', 'JEE_ADVANCED'] } };
  }
  if (ALLOWED_REEL_EXAMS.has(key)) {
    return { exam: key };
  }
  return {};
}

function getPreferredExamsForTrack(targetExam?: string | null, academicClass?: string | null): string[] {
  const prefs: string[] = [];
  const tex = (targetExam || '').toUpperCase();
  const cls = (academicClass || '').toUpperCase();
  if (tex === 'JEE_MAINS') prefs.push('JEE_MAIN', 'JEE_ADVANCED');
  else if (tex === 'GATE') prefs.push('GATE');
  else if (tex === 'IIT_JAM') prefs.push('IIT_JAM');
  if (cls === 'CLASS_12') prefs.push('CLASS_12');
  else if (cls === 'CLASS_10') prefs.push('CLASS_10');
  return Array.from(new Set(prefs));
}

function mapReelItemResponse(r: any) {
  const linked = r.linkedTest
    ? {
        id: r.linkedTest.id,
        title: r.linkedTest.title,
        examCategory: r.linkedTest.examCategory,
        academicClass: r.linkedTest.academicClass || null,
        subject: r.linkedTest.subject || null,
        totalQuestions: r.linkedTest.totalQuestions,
        totalMarks: r.linkedTest.totalMarks,
        durationMinutes: r.linkedTest.durationMinutes,
        isFree: Boolean(r.linkedTest.isFree),
        hasRevisionNotes: Boolean(r.linkedTest.revisionNote),
      }
    : null;

  const customNotesUrl = r.notesUrl ? String(r.notesUrl).trim() : null;
  const hasNotes = Boolean(customNotesUrl || linked?.hasRevisionNotes);

  return {
    id: r.id,
    slug: r.slug,
    youtubeVideoId: r.youtubeVideoId,
    youtubeUrl: r.youtubeUrl,
    title: r.title,
    exam: r.exam,
    yearLabel: r.yearLabel || null,
    subject: r.subject || null,
    chapter: r.chapter || null,
    linkedTestId: r.linkedTestId || null,
    linkedTest: linked,
    notesUrl: customNotesUrl,
    hasNotes,
    isPinned: Boolean(r.isPinned),
    sortOrder: r.sortOrder,
    isActive: Boolean(r.isActive),
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
    updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : r.updatedAt,
  };
}

// Lightweight public cache for active reels list
interface ReelsCacheEntry {
  items: ReturnType<typeof mapReelItemResponse>[];
  ts: number;
}
const REELS_CACHE_TTL_MS = 30 * 1000;
let activeReelsCache: ReelsCacheEntry | null = null;

export function clearPyqReelsCache(): void {
  activeReelsCache = null;
}

async function getCachedActiveReels() {
  if (!isDbConfigured || !prisma) return [];
  if (activeReelsCache && Date.now() - activeReelsCache.ts < REELS_CACHE_TTL_MS) {
    return activeReelsCache.items;
  }

  const rows = await prisma.pyqReel.findMany({
    where: { isActive: true },
    orderBy: [{ isPinned: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }],
    include: {
      linkedTest: {
        select: {
          id: true,
          title: true,
          examCategory: true,
          academicClass: true,
          subject: true,
          totalQuestions: true,
          totalMarks: true,
          durationMinutes: true,
          isFree: true,
          revisionNote: {
            select: { id: true }, // NEVER select pdfData Bytes
          },
        },
      },
    },
  });

  const items = rows.map(mapReelItemResponse);
  activeReelsCache = { items, ts: Date.now() };
  return items;
}

function sanitizeNotesUrl(raw?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\/(?!\/)/.test(trimmed)) return trimmed.slice(0, 500);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 500);
    }
  } catch {
    return null;
  }
  return null;
}

// ─── 1. Public: Paginated PYQ Reels Feed (GET /api/pyq-reels) ───
router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.json({ items: [], total: 0, hasMore: false, activeIndex: 0 });
      return;
    }

    const examParam = String(req.query.exam || 'ALL').trim().toUpperCase();
    const videoSlug = typeof req.query.video === 'string' ? req.query.video.trim() : '';
    const offset = Math.max(0, Math.min(500, Number.parseInt(String(req.query.offset || '0'), 10) || 0));
    const limit = Math.max(1, Math.min(30, Number.parseInt(String(req.query.limit || '10'), 10) || 10));

    // Optional soft auth inspection for personalized track ordering on 'ALL'
    let trackPrefs: string[] = [];
    if (examParam === 'ALL' || examParam === 'SAB') {
      const authHeader = req.headers.authorization;
      const cookieToken = (req as any).cookies?.token || (req as any).cookies?.abhiyantra_token;
      const token =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : typeof cookieToken === 'string'
          ? cookieToken
          : null;
      const decoded = token ? verifyUserToken(token) : null;
      if (decoded?.targetExam || decoded?.academicClass) {
        trackPrefs = getPreferredExamsForTrack(decoded.targetExam, decoded.academicClass);
      }
    }

    let items = await getCachedActiveReels();

    // Filter in-memory using the same exam rules
    const examClause = getExamFilterClause(examParam);
    if (examClause.exam) {
      if (typeof examClause.exam === 'string') {
        items = items.filter((it) => it.exam === examClause.exam);
      } else if (Array.isArray(examClause.exam.in)) {
        const allowed = new Set<string>(examClause.exam.in);
        items = items.filter((it) => allowed.has(it.exam));
      }
    } else if (trackPrefs.length > 0) {
      const prefSet = new Set(trackPrefs);
      const pinned = items.filter((it) => it.isPinned);
      const preferred = items.filter((it) => !it.isPinned && prefSet.has(it.exam));
      const others = items.filter((it) => !it.isPinned && !prefSet.has(it.exam));
      items = [...pinned, ...preferred, ...others];
    }

    // If deep-linked (?video=<slug> or <id>), guarantee that card appears right at start or return exact window
    let startOffset = offset;
    let activeIndex = 0;
    if (videoSlug && offset === 0) {
      const foundIdx = items.findIndex(
        (it) => it.slug === videoSlug || it.id === videoSlug || it.youtubeVideoId === videoSlug
      );
      if (foundIdx >= 0) {
        if (foundIdx >= limit) {
          // Move deep-linked item to front so initial 10 items include it seamlessly
          const copy = items.slice();
          const [picked] = copy.splice(foundIdx, 1);
          copy.unshift(picked);
          items = copy;
          activeIndex = 0;
        } else {
          activeIndex = foundIdx;
        }
      }
    }

    const total = items.length;
    const paged = items.slice(startOffset, startOffset + limit);
    const hasMore = startOffset + paged.length < total;

    if (trackPrefs.length > 0 || req.headers.authorization || (req as any).cookies?.token) {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=20, s-maxage=45, stale-while-revalidate=120');
    }
    res.json({
      items: paged,
      total,
      hasMore,
      activeIndex,
    });
  } catch (err: any) {
    console.error('Error fetching PYQ reels feed:', err);
    res.status(500).json({ error: err.message || 'Failed to load PYQ reels.' });
  }
});

// ─── 2. Public: Lightweight Analytics Event Tracking (POST /api/pyq-reels/events) ───
const VALID_REEL_EVENTS = new Set([
  'reel_view',
  'reel_test_click',
  'reel_notes_click',
  'reel_share',
  'reel_filter',
]);

router.post('/events', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.json({ ok: true });
      return;
    }

    const eventType = String(req.body?.eventType || '').trim();
    if (!VALID_REEL_EVENTS.has(eventType)) {
      res.status(400).json({ error: 'Invalid reel eventType.' });
      return;
    }

    const reelId = typeof req.body?.reelId === 'string' && req.body.reelId.trim() ? req.body.reelId.trim() : null;
    const slug = typeof req.body?.slug === 'string' ? req.body.slug.trim().slice(0, 100) || null : null;
    const exam = typeof req.body?.exam === 'string' ? req.body.exam.trim().slice(0, 40) || null : null;
    const filterChip =
      typeof req.body?.filterChip === 'string' ? req.body.filterChip.trim().slice(0, 40) || null : null;

    let userId: string | null = null;
    const authHeader = req.headers.authorization;
    const cookieToken = (req as any).cookies?.token || (req as any).cookies?.abhiyantra_token;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : typeof cookieToken === 'string'
        ? cookieToken
        : null;
    const decoded = token ? verifyUserToken(token) : null;
    if (decoded?.id) userId = decoded.id;

    let validReelId: string | null = null;
    if (reelId) {
      const exists = await prisma.pyqReel.findUnique({ where: { id: reelId }, select: { id: true } });
      if (exists) validReelId = exists.id;
    }

    await prisma.reelEvent.create({
      data: {
        eventType,
        reelId: validReelId,
        slug,
        exam,
        filterChip,
        userId,
      },
    });

    res.json({ ok: true });
  } catch (err) {
    // Non-fatal: never interrupt student playback because analytics failed
    console.error('Reel event tracking error:', err);
    res.json({ ok: false });
  }
});

// ─── 3. Staff: Fetch YouTube Metadata via oEmbed (GET /api/pyq-reels/admin/youtube-meta) ───
router.get('/admin/youtube-meta', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const videoId = extractYoutubeVideoId(rawUrl);
    if (!videoId) {
      res.status(400).json({ error: 'Invalid YouTube Short or Video URL / ID.' });
      return;
    }

    let duplicateWarning: { id: string; title: string; slug: string } | null = null;
    if (isDbConfigured && prisma) {
      const dup = await prisma.pyqReel.findFirst({
        where: { youtubeVideoId: videoId },
        select: { id: true, title: true, slug: true },
      });
      if (dup) duplicateWarning = dup;
    }

    let fetchedTitle: string | null = null;
    let authorName: string | null = null;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);
      if (oembedRes.ok) {
        const meta: any = await oembedRes.json();
        if (typeof meta?.title === 'string') fetchedTitle = meta.title.trim().slice(0, 140);
        if (typeof meta?.author_name === 'string') authorName = meta.author_name.trim();
      }
    } catch {
      // Optional oEmbed fetch — degrade gracefully
    }

    res.json({
      success: true,
      youtubeVideoId: videoId,
      normalizedUrl: `https://youtube.com/shorts/${videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      title: fetchedTitle,
      authorName,
      duplicateWarning,
    });
  } catch (err: any) {
    console.error('YouTube meta fetch error:', err);
    res.status(500).json({ error: err.message || 'Failed to parse YouTube video.' });
  }
});

// ─── 4. Staff: Manage All PYQ Reels + Linkable Tests + Event Stats ───
router.get('/admin/manage', requireTeacherOrAdmin, async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const [reels, linkableTests, groupedEvents] = await Promise.all([
      prisma.pyqReel.findMany({
        orderBy: [{ isPinned: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }],
        include: {
          linkedTest: {
            select: {
              id: true,
              title: true,
              examCategory: true,
              academicClass: true,
              subject: true,
              totalQuestions: true,
              totalMarks: true,
              durationMinutes: true,
              isFree: true,
              revisionNote: { select: { id: true } },
            },
          },
        },
      }),
      prisma.publishedTest.findMany({
        where: { isOfficial: true },
        orderBy: [{ examCategory: 'asc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          title: true,
          examCategory: true,
          academicClass: true,
          subject: true,
          totalQuestions: true,
          totalMarks: true,
          durationMinutes: true,
          isFree: true,
          revisionNote: { select: { id: true, fileName: true } },
        },
      }),
      prisma.reelEvent.groupBy({
        by: ['reelId', 'eventType'],
        where: { reelId: { not: null } },
        _count: { _all: true },
      }),
    ]);

    const statsByReel = new Map<string, { views: number; testClicks: number; notesClicks: number; shares: number }>();
    for (const g of groupedEvents) {
      if (!g.reelId) continue;
      const cur = statsByReel.get(g.reelId) || { views: 0, testClicks: 0, notesClicks: 0, shares: 0 };
      if (g.eventType === 'reel_view') cur.views += g._count._all;
      else if (g.eventType === 'reel_test_click') cur.testClicks += g._count._all;
      else if (g.eventType === 'reel_notes_click') cur.notesClicks += g._count._all;
      else if (g.eventType === 'reel_share') cur.shares += g._count._all;
      statsByReel.set(g.reelId, cur);
    }

    res.json({
      reels: reels.map((r) => ({
        ...mapReelItemResponse(r),
        stats: statsByReel.get(r.id) || { views: 0, testClicks: 0, notesClicks: 0, shares: 0 },
      })),
      linkableTests: linkableTests.map((t) => ({
        id: t.id,
        title: t.title,
        examCategory: t.examCategory,
        academicClass: t.academicClass,
        subject: t.subject,
        totalQuestions: t.totalQuestions,
        totalMarks: t.totalMarks,
        durationMinutes: t.durationMinutes,
        isFree: t.isFree,
        hasRevisionNotes: Boolean(t.revisionNote),
        revisionNotesFileName: t.revisionNote?.fileName || null,
      })),
    });
  } catch (err: any) {
    console.error('Error loading admin reels manage:', err);
    res.status(500).json({ error: err.message || 'Failed to load reels manager.' });
  }
});

// ─── 5. Staff: Create a New PYQ Reel (POST /api/pyq-reels/admin) ───
router.post('/admin', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const rawUrl = String(req.body?.youtubeUrl || '').trim();
    const youtubeVideoId = extractYoutubeVideoId(rawUrl);
    if (!youtubeVideoId) {
      res.status(400).json({ error: 'Please paste a valid YouTube Shorts or YouTube Video URL/ID.' });
      return;
    }

    const title = String(req.body?.title || '').trim().slice(0, 140);
    if (title.length < 3) {
      res.status(400).json({ error: 'Title must be at least 3 characters long.' });
      return;
    }

    const examRaw = String(req.body?.exam || 'JEE_MAIN').trim().toUpperCase();
    const exam = ALLOWED_REEL_EXAMS.has(examRaw) ? examRaw : 'JEE_MAIN';
    const yearLabel = typeof req.body?.yearLabel === 'string' ? req.body.yearLabel.trim().slice(0, 80) || null : null;
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim().slice(0, 80) || null : null;
    const chapter = typeof req.body?.chapter === 'string' ? req.body.chapter.trim().slice(0, 100) || null : null;
    const rawLinkedTestId =
      typeof req.body?.linkedTestId === 'string' && req.body.linkedTestId.trim() ? req.body.linkedTestId.trim() : null;
    const notesUrl = sanitizeNotesUrl(req.body?.notesUrl);
    const isPinned = Boolean(req.body?.isPinned);
    const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : true;
    const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Math.round(Number(req.body.sortOrder)) : 0;

    if (rawLinkedTestId) {
      const testExists = await prisma.publishedTest.findUnique({
        where: { id: rawLinkedTestId },
        select: { id: true },
      });
      if (!testExists) {
        res.status(400).json({ error: 'Selected linked test does not exist.' });
        return;
      }
    }

    const duplicateExisting = await prisma.pyqReel.findFirst({
      where: { youtubeVideoId },
      select: { id: true, title: true, slug: true },
    });
    if (duplicateExisting && !req.body?.allowDuplicate) {
      res.status(409).json({
        code: 'DUPLICATE_YOUTUBE_VIDEO',
        duplicate: duplicateExisting,
        error: `This YouTube video is already in "${duplicateExisting.title}" (${duplicateExisting.slug}). Confirm Save Again to add a duplicate.`,
      });
      return;
    }

    if (isPinned) {
      const pinnedCount = await prisma.pyqReel.count({ where: { isPinned: true } });
      if (pinnedCount >= 3) {
        res.status(400).json({ error: 'Maximum 3 Reels can be pinned at once. Unpin one first.' });
        return;
      }
    }

    const slugSeed =
      typeof req.body?.slug === 'string' && req.body.slug.trim()
        ? req.body.slug.trim()
        : `${exam.toLowerCase()}-${yearLabel || ''}-${chapter || title}`;
    const slug = await ensureUniqueSlug(slugSeed);

    const created = await prisma.pyqReel.create({
      data: {
        slug,
        youtubeVideoId,
        youtubeUrl: rawUrl.startsWith('http') ? rawUrl.slice(0, 400) : `https://youtube.com/shorts/${youtubeVideoId}`,
        title,
        exam,
        yearLabel,
        subject,
        chapter,
        linkedTestId: rawLinkedTestId,
        notesUrl,
        isPinned,
        sortOrder,
        isActive,
        createdById: req.user!.id,
      },
      include: {
        linkedTest: {
          select: {
            id: true,
            title: true,
            examCategory: true,
            academicClass: true,
            subject: true,
            totalQuestions: true,
            totalMarks: true,
            durationMinutes: true,
            isFree: true,
            revisionNote: { select: { id: true } },
          },
        },
      },
    });

    clearPyqReelsCache();
    clearOfficialTestsCache();

    res.status(201).json({
      success: true,
      reel: mapReelItemResponse(created),
    });
  } catch (err: any) {
    console.error('Error creating PYQ reel:', err);
    res.status(500).json({ error: err.message || 'Failed to create PYQ reel.' });
  }
});

// ─── 6. Staff: Batch Reorder PYQ Reels (PATCH /api/pyq-reels/admin/reorder) ───
router.patch('/admin/reorder', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const orderedIds: string[] = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];

    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'orderedIds array is required.' });
      return;
    }

    await prisma.$transaction(
      orderedIds.map((id: string, idx: number) =>
        prisma!.pyqReel.updateMany({
          where: { id },
          data: { sortOrder: idx },
        })
      )
    );

    clearPyqReelsCache();
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error reordering PYQ reels:', err);
    res.status(500).json({ error: err.message || 'Failed to reorder reels.' });
  }
});

// ─── 7. Staff: Update a PYQ Reel (PATCH /api/pyq-reels/admin/:id) ───
router.patch('/admin/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const id = String(req.params.id || '').trim();
    const existing = await prisma.pyqReel.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'PYQ Reel not found.' });
      return;
    }

    const data: Record<string, any> = {};

    if (req.body?.youtubeUrl !== undefined) {
      const rawUrl = String(req.body.youtubeUrl || '').trim();
      const videoId = extractYoutubeVideoId(rawUrl);
      if (!videoId) {
        res.status(400).json({ error: 'Invalid YouTube Short or Video URL/ID.' });
        return;
      }
      if (videoId !== existing.youtubeVideoId && !req.body?.allowDuplicate) {
        const dup = await prisma.pyqReel.findFirst({
          where: { youtubeVideoId: videoId, id: { not: id } },
          select: { id: true, title: true, slug: true },
        });
        if (dup) {
          res.status(409).json({
            code: 'DUPLICATE_YOUTUBE_VIDEO',
            duplicate: dup,
            error: `This YouTube video is already used in "${dup.title}". Confirm Save Again to allow duplicate.`,
          });
          return;
        }
      }
      data.youtubeVideoId = videoId;
      data.youtubeUrl = rawUrl.startsWith('http') ? rawUrl.slice(0, 400) : `https://youtube.com/shorts/${videoId}`;
    }

    if (req.body?.title !== undefined) {
      const t = String(req.body.title || '').trim().slice(0, 140);
      if (t.length < 3) {
        res.status(400).json({ error: 'Title must be at least 3 characters.' });
        return;
      }
      data.title = t;
    }

    if (req.body?.exam !== undefined) {
      const ex = String(req.body.exam || '').trim().toUpperCase();
      if (ALLOWED_REEL_EXAMS.has(ex)) data.exam = ex;
    }

    if (req.body?.yearLabel !== undefined) {
      data.yearLabel = typeof req.body.yearLabel === 'string' ? req.body.yearLabel.trim().slice(0, 80) || null : null;
    }
    if (req.body?.subject !== undefined) {
      data.subject = typeof req.body.subject === 'string' ? req.body.subject.trim().slice(0, 80) || null : null;
    }
    if (req.body?.chapter !== undefined) {
      data.chapter = typeof req.body.chapter === 'string' ? req.body.chapter.trim().slice(0, 100) || null : null;
    }

    if (req.body?.linkedTestId !== undefined) {
      const nextTestId =
        typeof req.body.linkedTestId === 'string' && req.body.linkedTestId.trim()
          ? req.body.linkedTestId.trim()
          : null;
      if (nextTestId) {
        const testExists = await prisma.publishedTest.findUnique({ where: { id: nextTestId }, select: { id: true } });
        if (!testExists) {
          res.status(400).json({ error: 'Selected linked test does not exist.' });
          return;
        }
      }
      data.linkedTestId = nextTestId;
    }

    if (req.body?.notesUrl !== undefined) {
      data.notesUrl = sanitizeNotesUrl(req.body.notesUrl);
    }

    if (req.body?.isPinned !== undefined) {
      const nextPinned = Boolean(req.body.isPinned);
      if (nextPinned && !existing.isPinned) {
        const pinnedCount = await prisma.pyqReel.count({ where: { isPinned: true } });
        if (pinnedCount >= 3) {
          res.status(400).json({ error: 'Maximum 3 Reels can be pinned at once. Unpin one first.' });
          return;
        }
      }
      data.isPinned = nextPinned;
    }

    if (req.body?.isActive !== undefined) {
      data.isActive = Boolean(req.body.isActive);
    }

    if (req.body?.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))) {
      data.sortOrder = Math.round(Number(req.body.sortOrder));
    }

    if (req.body?.slug !== undefined) {
      const desiredSlug = String(req.body.slug || '').trim();
      if (desiredSlug) {
        data.slug = await ensureUniqueSlug(desiredSlug, id);
      }
    }

    const updated = await prisma.pyqReel.update({
      where: { id },
      data,
      include: {
        linkedTest: {
          select: {
            id: true,
            title: true,
            examCategory: true,
            academicClass: true,
            subject: true,
            totalQuestions: true,
            totalMarks: true,
            durationMinutes: true,
            isFree: true,
            revisionNote: { select: { id: true } },
          },
        },
      },
    });

    clearPyqReelsCache();
    clearOfficialTestsCache();

    res.json({
      success: true,
      reel: mapReelItemResponse(updated),
    });
  } catch (err: any) {
    console.error('Error updating PYQ reel:', err);
    res.status(500).json({ error: err.message || 'Failed to update PYQ reel.' });
  }
});

// ─── 8. Staff: Delete a PYQ Reel (DELETE /api/pyq-reels/admin/:id) ───
router.delete('/admin/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const id = String(req.params.id || '').trim();
    await prisma.pyqReel.delete({ where: { id } });

    clearPyqReelsCache();
    clearOfficialTestsCache();
    res.json({ success: true });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'PYQ reel not found.' });
      return;
    }
    console.error('Error deleting PYQ reel:', err);
    res.status(500).json({ error: err.message || 'Failed to delete PYQ reel.' });
  }
});

export default router;
