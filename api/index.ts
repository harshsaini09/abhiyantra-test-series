import type { IncomingMessage, ServerResponse } from 'http';
import app from '../server/app.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  // Check if DATABASE_URL is set and valid
  const hasDb = Boolean(
    process.env.DATABASE_URL &&
      (process.env.DATABASE_URL.startsWith('postgresql://') ||
        process.env.DATABASE_URL.startsWith('postgres://'))
  );

  // Fail closed when DATABASE_URL is missing in serverless production (only health check & read-only auth/me return cleanly)
  if (!hasDb) {
    const url = req.url || '';
    res.setHeader('Content-Type', 'application/json');

    if (url.includes('/health')) {
      res.statusCode = 200;
      res.end(JSON.stringify({ status: 'ok', brand: 'abhiyantra', dbConfigured: false }));
      return;
    }
    if (url.includes('/auth/me') && req.method === 'GET') {
      res.statusCode = 200;
      res.end(JSON.stringify({ user: null }));
      return;
    }

    res.statusCode = 503;
    res.end(JSON.stringify({ error: 'Database is not configured on the server.' }));
    return;
  }

  // When database IS connected, forward to Express and await response completion
  try {
    await new Promise<void>((resolve, reject) => {
      res.on('finish', resolve);
      res.on('close', resolve);
      res.on('error', reject);
      (app as any)(req, res, (err?: unknown) => {
        if (err) reject(err);
      });
    });
  } catch (err) {
    console.error('Server app error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Internal server error.' }));
    }
  }
}
