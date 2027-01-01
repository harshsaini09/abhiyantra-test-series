import { Router, Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma, isDbConfigured } from './db.js';
import { AuthenticatedRequest, JWT_SECRET, requireAdmin, requireTeacherOrAdmin } from './auth.js';

const router = Router();

const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const YOUTUBE_CSRF_COOKIE = 'yt_oauth_nonce';

const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
];

const ALLOWED_OAUTH_ORIGINS = new Set<string>([
  'https://abhiyantra.in',
  'https://www.abhiyantra.in',
  'https://abhiyantra-test-series.vercel.app',
]);
for (const envUrl of [process.env.APP_URL, process.env.FRONTEND_URL]) {
  if (envUrl && envUrl.trim()) {
    ALLOWED_OAUTH_ORIGINS.add(envUrl.trim().replace(/\/+$/, ''));
  }
}

function resolveRequestOrigin(req: Request): string {
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const candidate = hostHeader ? `${protoHeader}://${hostHeader}` : '';
  if (candidate && (ALLOWED_OAUTH_ORIGINS.has(candidate) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(candidate))) {
    return candidate;
  }
  return (process.env.APP_URL || process.env.FRONTEND_URL || 'https://abhiyantra.in').replace(
    /\/+$/,
    ''
  );
}

function getYoutubeRedirectUri(req: Request): string {
  return `${resolveRequestOrigin(req)}/api/youtube/callback`;
}

function sanitizeReturnPath(raw: unknown): string {
  if (typeof raw !== 'string') return '/jam/lectures';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/jam/lectures';
  return trimmed.slice(0, 120);
}

// ─── GET /api/youtube/status (Teacher / Admin) ───────────────────────────
router.get('/status', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const expectedRedirectUri = getYoutubeRedirectUri(req);
    const hasClientId = Boolean(GOOGLE_CLIENT_ID.trim());
    const hasClientSecret = Boolean(GOOGLE_CLIENT_SECRET.trim());

    let connection: {
      channelId: string | null;
      channelTitle: string | null;
      channelHandle: string | null;
      connectedEmail: string | null;
      updatedAt: Date;
    } | null = null;

    if (isDbConfigured && prisma) {
      connection = await prisma.youtubeChannelConnection.findUnique({
        where: { id: 'primary' },
        select: {
          channelId: true,
          channelTitle: true,
          channelHandle: true,
          connectedEmail: true,
          updatedAt: true,
        },
      });
    }

    const envFallbackConnected = Boolean(process.env.YOUTUBE_REFRESH_TOKEN?.trim());

    res.json({
      success: true,
      configured: hasClientId && hasClientSecret,
      hasClientId,
      hasClientSecret,
      expectedRedirectUri,
      connected: Boolean(connection || envFallbackConnected),
      channelId: connection?.channelId || null,
      channelTitle: connection?.channelTitle || (envFallbackConnected ? 'Env Connected Channel' : null),
      channelHandle: connection?.channelHandle || null,
      connectedEmail: connection?.connectedEmail || null,
      updatedAt: connection?.updatedAt ? connection.updatedAt.toISOString() : null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to check YouTube connection status.' });
  }
});

// ─── GET /api/youtube/auth-url (Admin Only: 1-Time Channel Connect) ──────
router.get('/auth-url', requireAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      res.status(400).json({
        error:
          'GOOGLE_CLIENT_SECRET is missing in environment variables. Add GOOGLE_CLIENT_SECRET from Google Cloud Console to Vercel / .env first.',
      });
      return;
    }
    const redirectUri = getYoutubeRedirectUri(req);
    const returnTo = sanitizeReturnPath(req.query.returnTo);
    const csrfNonce = crypto.randomBytes(24).toString('hex');
    const stateToken = jwt.sign(
      {
        adminId: req.user?.id || 'admin',
        adminEmail: req.user?.email || '',
        returnTo,
        redirectUri,
        nonce: csrfNonce,
      },
      JWT_SECRET,
      { expiresIn: '15m' }
    );

    res.cookie(YOUTUBE_CSRF_COOKIE, csrfNonce, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production' || req.secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 15 * 60 * 1000,
    });

    const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, redirectUri);
    const url = oauthClient.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: YOUTUBE_SCOPES,
      state: stateToken,
      include_granted_scopes: true,
    });

    res.json({ success: true, url, redirectUri });
  } catch (err: any) {
    console.error('YouTube auth-url error:', err);
    res.status(500).json({ error: 'Failed to generate YouTube OAuth URL.' });
  }
});

// ─── GET /api/youtube/callback (Google OAuth2 Redirect Target) ────────────
router.get('/callback', async (req: Request, res: Response): Promise<void> => {
  const origin = resolveRequestOrigin(req);
  let returnTo = '/jam/lectures';

  try {
    const oauthError = req.query.error ? String(req.query.error) : '';
    const code = req.query.code ? String(req.query.code) : '';
    const stateRaw = req.query.state ? String(req.query.state) : '';
    const cookieNonce = typeof req.cookies?.[YOUTUBE_CSRF_COOKIE] === 'string' ? req.cookies[YOUTUBE_CSRF_COOKIE] : '';

    if (stateRaw) {
      try {
        const parsedState = jwt.verify(stateRaw, JWT_SECRET) as any;
        returnTo = sanitizeReturnPath(parsedState?.returnTo);
      } catch {
        res.redirect(`${origin}${returnTo}?yt_error=${encodeURIComponent('OAuth session expired. Please try connecting again.')}`);
        return;
      }
    }

    if (oauthError) {
      res.redirect(`${origin}${returnTo}?yt_error=${encodeURIComponent(`Google authorization denied: ${oauthError}`)}`);
      return;
    }
    if (!code || !stateRaw) {
      res.redirect(`${origin}${returnTo}?yt_error=${encodeURIComponent('Missing authorization code from Google.')}`);
      return;
    }
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      res.redirect(`${origin}${returnTo}?yt_error=${encodeURIComponent('Server missing GOOGLE_CLIENT_SECRET.')}`);
      return;
    }
    if (!isDbConfigured || !prisma) {
      res.redirect(`${origin}${returnTo}?yt_error=${encodeURIComponent('Database unavailable.')}`);
      return;
    }

    const parsedState = jwt.verify(stateRaw, JWT_SECRET) as any;
    if (!parsedState?.nonce || !cookieNonce || parsedState.nonce !== cookieNonce) {
      res.redirect(`${origin}${returnTo}?yt_error=${encodeURIComponent('Invalid OAuth browser session. Please retry connecting from Admin settings.')}`);
      return;
    }
    res.clearCookie(YOUTUBE_CSRF_COOKIE, { path: '/' });

    const parsedRedirectOrigin = (() => {
      try {
        return typeof parsedState?.redirectUri === 'string' ? new URL(parsedState.redirectUri).origin : '';
      } catch {
        return '';
      }
    })();
    const redirectUri =
      typeof parsedState?.redirectUri === 'string' &&
      (ALLOWED_OAUTH_ORIGINS.has(parsedRedirectOrigin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(parsedRedirectOrigin))
        ? parsedState.redirectUri
        : getYoutubeRedirectUri(req);

    const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, redirectUri);
    const { tokens } = await oauthClient.getToken({ code, redirect_uri: redirectUri });

    const existing = await prisma.youtubeChannelConnection.findUnique({
      where: { id: 'primary' },
      select: { refreshToken: true },
    });

    const finalRefreshToken = tokens.refresh_token || existing?.refreshToken || '';
    if (!finalRefreshToken) {
      res.redirect(
        `${origin}${returnTo}?yt_error=${encodeURIComponent(
          'Google did not return a refresh token. Revoke app access in myaccount.google.com/permissions and reconnect.'
        )}`
      );
      return;
    }

    let channelId: string | null = null;
    let channelTitle: string | null = null;
    let channelHandle: string | null = null;

    if (tokens.access_token) {
      try {
        const chRes = await fetch(
          'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
          {
            headers: { Authorization: `Bearer ${tokens.access_token}` },
          }
        );
        if (chRes.ok) {
          const chData = (await chRes.json()) as any;
          const first = Array.isArray(chData?.items) ? chData.items[0] : null;
          if (first) {
            channelId = first.id || null;
            channelTitle = first.snippet?.title || null;
            channelHandle = first.snippet?.customUrl || null;
          }
        }
      } catch {
        // Channel metadata is optional; token still works
      }
    }

    await prisma.youtubeChannelConnection.upsert({
      where: { id: 'primary' },
      update: {
        channelId,
        channelTitle: channelTitle || 'Connected YouTube Channel',
        channelHandle,
        connectedEmail: parsedState?.adminEmail || null,
        refreshToken: finalRefreshToken,
        scope: YOUTUBE_SCOPES.join(' '),
        connectedById: parsedState?.adminId || null,
      },
      create: {
        id: 'primary',
        channelId,
        channelTitle: channelTitle || 'Connected YouTube Channel',
        channelHandle,
        connectedEmail: parsedState?.adminEmail || null,
        refreshToken: finalRefreshToken,
        scope: YOUTUBE_SCOPES.join(' '),
        connectedById: parsedState?.adminId || null,
      },
    });

    res.redirect(`${origin}${returnTo}?yt_connected=1`);
  } catch (err: any) {
    console.error('YouTube callback error:', err);
    res.redirect(
      `${origin}${returnTo}?yt_error=${encodeURIComponent('Failed to connect YouTube channel.')}`
    );
  }
});

// ─── DELETE /api/youtube/disconnect (Admin Only) ─────────────────────────
router.delete('/disconnect', requireAdmin, async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (isDbConfigured && prisma) {
      await prisma.youtubeChannelConnection.deleteMany({ where: { id: 'primary' } });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to disconnect YouTube channel.' });
  }
});

// ─── POST /api/youtube/init-upload (Teacher / Admin) ─────────────────────
// Returns a short-lived YouTube Resumable Upload session URL so the browser
// uploads large video files DIRECTLY to YouTube (bypassing Vercel 4.5MB limit).
router.post('/init-upload', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      res.status(400).json({
        error:
          'GOOGLE_CLIENT_SECRET is not configured yet on the server. Add GOOGLE_CLIENT_SECRET in Vercel Environment Variables.',
      });
      return;
    }

    let refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim() || '';
    let channelTitle: string | null = null;

    if (isDbConfigured && prisma) {
      const conn = await prisma.youtubeChannelConnection.findUnique({
        where: { id: 'primary' },
        select: { refreshToken: true, channelTitle: true },
      });
      if (conn?.refreshToken) {
        refreshToken = conn.refreshToken;
        channelTitle = conn.channelTitle;
      }
    }

    if (!refreshToken) {
      res.status(400).json({
        error:
          'YouTube channel is not connected yet. Master Admin needs to click "Connect YouTube Channel" once.',
      });
      return;
    }

    const { title, description, fileSize, mimeType } = req.body || {};
    const cleanTitle = String(title || 'Abhiyantra Lecture').trim().slice(0, 100) || 'Abhiyantra Lecture';
    const cleanDesc = String(description || 'Uploaded via Abhiyantra Platform').trim().slice(0, 4800);
    const parsedSize = Number(fileSize);
    const contentType =
      typeof mimeType === 'string' && mimeType.startsWith('video/') ? mimeType : 'video/mp4';

    const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);
    oauthClient.setCredentials({ refresh_token: refreshToken });

    const tokenRes = await oauthClient.getAccessToken();
    const accessToken = tokenRes?.token;
    if (!accessToken) {
      res.status(401).json({
        error:
          'Could not refresh YouTube access token. Master Admin should reconnect the YouTube channel.',
      });
      return;
    }

    const browserOrigin =
      typeof req.headers.origin === 'string' && req.headers.origin.startsWith('http')
        ? req.headers.origin
        : resolveRequestOrigin(req);

    const ytHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': contentType,
      Origin: browserOrigin,
    };
    if (Number.isFinite(parsedSize) && parsedSize > 0) {
      ytHeaders['X-Upload-Content-Length'] = String(Math.round(parsedSize));
    }

    const ytRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: ytHeaders,
        body: JSON.stringify({
          snippet: {
            title: cleanTitle,
            description: cleanDesc,
            categoryId: '27', // Education
          },
          status: {
            privacyStatus: 'unlisted',
            selfDeclaredMadeForKids: false,
            embeddable: true,
          },
        }),
      }
    );

    if (!ytRes.ok) {
      const errText = await ytRes.text().catch(() => '');
      let parsedMsg = `YouTube upload init failed (${ytRes.status})`;
      try {
        const errJson = JSON.parse(errText);
        parsedMsg = errJson?.error?.message || parsedMsg;
      } catch {
        if (errText) parsedMsg = `${parsedMsg}: ${errText.slice(0, 200)}`;
      }
      res.status(ytRes.status >= 400 && ytRes.status < 500 ? ytRes.status : 502).json({
        error: parsedMsg,
      });
      return;
    }

    const uploadUrl = ytRes.headers.get('location');
    if (!uploadUrl) {
      res.status(502).json({ error: 'YouTube did not return a resumable upload session URL.' });
      return;
    }

    res.json({
      success: true,
      uploadUrl,
      channelTitle,
      privacyStatus: 'unlisted',
    });
  } catch (err: any) {
    console.error('POST /api/youtube/init-upload error:', err);
    res.status(500).json({ error: err?.message || 'Failed to start direct YouTube upload.' });
  }
});

export default router;
