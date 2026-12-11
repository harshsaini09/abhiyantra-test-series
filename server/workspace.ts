import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { AuthenticatedRequest, invalidateLiveAuthUserCache, requireAuth } from './auth.js';

const router = Router();

const MAX_PROJECTS_PER_USER = 30;
const MAX_FILES_PER_PROJECT = 25;
const MAX_FILE_BYTES = 200_000;
const MAX_PROJECT_BYTES = 2_000_000;

interface IncomingFile {
  path: string;
  content: string;
}

function slugifyProject(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `project-${Date.now().toString(36).slice(-4)}`;
}

export function buildStudentRepoSlug(name: string, userId: string): string {
  const cleanName = (name || 'student')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const cleanId = (userId || 'usr')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(-6);
  return `${cleanName || 'student'}-${cleanId || '0000'}`;
}

function sanitizeFilePath(raw: string): string | null {
  const normalized = String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!normalized || normalized.length > 120) return null;
  if (normalized.includes('..') || normalized.includes('\0')) return null;
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  const safeParts = parts.map((p) => p.replace(/[^a-zA-Z0-9._-]/g, '_'));
  return safeParts.join('/');
}

function validateAndSanitizeFiles(input: unknown): { files: IncomingFile[]; error?: string } {
  if (!Array.isArray(input) || input.length === 0) {
    return { files: [], error: 'At least one file is required in the project.' };
  }
  if (input.length > MAX_FILES_PER_PROJECT) {
    return { files: [], error: `Maximum ${MAX_FILES_PER_PROJECT} files allowed per project.` };
  }
  const seen = new Set<string>();
  const clean: IncomingFile[] = [];
  let totalBytes = 0;

  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const safePath = sanitizeFilePath((item as any).path);
    if (!safePath) {
      return { files: [], error: `Invalid file path: ${String((item as any).path || '')}` };
    }
    if (seen.has(safePath)) continue;
    seen.add(safePath);

    const content = String((item as any).content ?? '');
    const byteLen = Buffer.byteLength(content, 'utf8');
    if (byteLen > MAX_FILE_BYTES) {
      return { files: [], error: `File "${safePath}" exceeds 200 KB limit.` };
    }
    totalBytes += byteLen;
    if (totalBytes > MAX_PROJECT_BYTES) {
      return { files: [], error: 'Total project size exceeds 2 MB free cloud limit.' };
    }
    clean.push({ path: safePath, content });
  }

  if (clean.length === 0) {
    return { files: [], error: 'No valid files found.' };
  }
  return { files: clean };
}

function getStudentGithubConfig() {
  const org = (process.env.GITHUB_STUDENTS_ORG || '').trim();
  const token = (process.env.GITHUB_STUDENTS_TOKEN || '').trim();
  const mainRepo = (process.env.GITHUB_REPO || 'abhiyantra-test-series').trim().toLowerCase();
  const mainOwner = (process.env.GITHUB_OWNER || 'harshsaini09').trim().toLowerCase();

  // Safety invariant: never target or clash with the platform's main code repository
  const isClashingWithMain =
    Boolean(org) && org.toLowerCase() === mainOwner && mainRepo === 'abhiyantra-students';

  return {
    org,
    token,
    isConfigured: Boolean(org && token && !isClashingWithMain),
  };
}

async function githubApiFetch(url: string, token: string, init: RequestInit = {}) {
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'Abhiyantra-Student-Workspace',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
}

async function ensureStudentOrgRepo(
  org: string,
  token: string,
  repoSlug: string,
  studentName: string
): Promise<{ ok: boolean; repoName: string; htmlUrl?: string; error?: string }> {
  const checkRes = await githubApiFetch(`https://api.github.com/repos/${org}/${repoSlug}`, token);
  if (checkRes.ok) {
    const info = (await checkRes.json()) as any;
    return { ok: true, repoName: repoSlug, htmlUrl: info?.html_url };
  }
  if (checkRes.status !== 404) {
    const errText = await checkRes.text();
    return { ok: false, repoName: repoSlug, error: `GitHub repo check failed (${checkRes.status}): ${errText}` };
  }

  const createRes = await githubApiFetch(`https://api.github.com/orgs/${org}/repos`, token, {
    method: 'POST',
    body: JSON.stringify({
      name: repoSlug,
      private: true,
      auto_init: true,
      description: `Abhiyantra Coding Workspace for ${studentName}`,
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    return {
      ok: false,
      repoName: repoSlug,
      error: `Failed to create repository in ${org} (${createRes.status}): ${errText}`,
    };
  }
  const created = (await createRes.json()) as any;
  return { ok: true, repoName: repoSlug, htmlUrl: created?.html_url };
}

async function commitProjectFilesToGitHub(params: {
  org: string;
  token: string;
  repoName: string;
  branch: string;
  projectTitle: string;
  projectSlug: string;
  files: IncomingFile[];
}): Promise<{ ok: boolean; commitUrl?: string; error?: string }> {
  const { org, token, repoName, branch, projectTitle, projectSlug, files } = params;

  // Retry brief ref lookup because a newly created auto_init repo may take ~1s for branch readiness
  let headSha: string | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const refRes = await githubApiFetch(
      `https://api.github.com/repos/${org}/${repoName}/git/ref/heads/${branch}`,
      token
    );
    if (refRes.ok) {
      const refJson = (await refRes.json()) as any;
      headSha = refJson?.object?.sha || null;
      if (headSha) break;
    }
    await new Promise((r) => setTimeout(r, 800));
  }

  if (!headSha) {
    return { ok: false, error: 'GitHub branch is still initializing. Please try syncing again in a few seconds.' };
  }

  const commitRes = await githubApiFetch(
    `https://api.github.com/repos/${org}/${repoName}/git/commits/${headSha}`,
    token
  );
  if (!commitRes.ok) {
    return { ok: false, error: `Could not fetch base commit (${commitRes.status}).` };
  }
  const commitJson = (await commitRes.json()) as any;
  const baseTreeSha = commitJson?.tree?.sha;

  const allFiles: IncomingFile[] = [...files];
  const hasReadme = allFiles.some((f) => f.path.toLowerCase() === 'readme.md');
  if (!hasReadme) {
    allFiles.push({
      path: 'README.md',
      content: `# ${projectTitle}\n\nCreated and synced from **Abhiyantra Skill Courses Workspace**.\n`,
    });
  }

  const treeEntries = allFiles.map((f) => ({
    path: `projects/${projectSlug}/${f.path}`,
    mode: '100644',
    type: 'blob',
    content: f.content,
  }));

  const treeRes = await githubApiFetch(`https://api.github.com/repos/${org}/${repoName}/git/trees`, token, {
    method: 'POST',
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeEntries,
    }),
  });
  if (!treeRes.ok) {
    const errText = await treeRes.text();
    return { ok: false, error: `GitHub tree creation failed (${treeRes.status}): ${errText}` };
  }
  const treeJson = (await treeRes.json()) as any;

  const newCommitRes = await githubApiFetch(`https://api.github.com/repos/${org}/${repoName}/git/commits`, token, {
    method: 'POST',
    body: JSON.stringify({
      message: `sync(project): ${projectTitle}`,
      tree: treeJson.sha,
      parents: [headSha],
    }),
  });
  if (!newCommitRes.ok) {
    return { ok: false, error: `GitHub commit failed (${newCommitRes.status}).` };
  }
  const newCommit = (await newCommitRes.json()) as any;

  const updateRefRes = await githubApiFetch(
    `https://api.github.com/repos/${org}/${repoName}/git/refs/heads/${branch}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ sha: newCommit.sha, force: false }),
    }
  );
  if (!updateRefRes.ok) {
    return { ok: false, error: `Failed to push branch ref (${updateRefRes.status}).` };
  }

  return {
    ok: true,
    commitUrl: `https://github.com/${org}/${repoName}/tree/${branch}/projects/${projectSlug}`,
  };
}

// ─── GET /api/workspace/summary ──────────────────────────────────────────
router.get('/summary', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }

    const userRecord = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, name: true, email: true, githubStudentRepo: true },
    });

    const [projects, enrollments, completedLessonsCount] = await Promise.all([
      prisma.skillProject.findMany({
        where: { userId: req.user.id },
        orderBy: { updatedAt: 'desc' },
        include: {
          files: {
            orderBy: { path: 'asc' },
          },
        },
      }),
      prisma.courseEnrollment.findMany({
        where: { userId: req.user.id },
        orderBy: { updatedAt: 'desc' },
        include: {
          course: {
            include: {
              modules: {
                include: {
                  lessons: { select: { id: true } },
                },
              },
            },
          },
        },
      }),
      prisma.lessonProgress.count({
        where: { userId: req.user.id, completed: true },
      }),
    ]);

    const completedSetRows = await prisma.lessonProgress.findMany({
      where: { userId: req.user.id, completed: true },
      select: { lessonId: true },
    });
    const completedIds = new Set(completedSetRows.map((r) => r.lessonId));

    const enrolledCourses = enrollments.map((e) => {
      const totalLessons = e.course.modules.reduce((sum, m) => sum + m.lessons.length, 0);
      const doneLessons = e.course.modules.reduce(
        (sum, m) => sum + m.lessons.filter((l) => completedIds.has(l.id)).length,
        0
      );
      return {
        id: e.course.id,
        slug: e.course.slug,
        title: e.course.title,
        track: e.course.track,
        category: e.course.category,
        lastLessonId: e.lastLessonId,
        totalLessons,
        completedLessons: doneLessons,
        updatedAt: e.updatedAt,
      };
    });

    const ghCfg = getStudentGithubConfig();
    const expectedRepoSlug =
      userRecord?.githubStudentRepo || buildStudentRepoSlug(req.user.name, req.user.id);

    res.json({
      success: true,
      githubOrg: ghCfg.org || 'abhiyantra-students',
      githubSyncConfigured: ghCfg.isConfigured,
      githubStudentRepo: userRecord?.githubStudentRepo || null,
      expectedRepoSlug,
      completedLessonsCount,
      enrolledCourses,
      projects,
    });
  } catch (err: any) {
    console.error('GET /api/workspace/summary error:', err);
    res.status(500).json({ error: err?.message || 'Failed to fetch student workspace.' });
  }
});

// ─── GET /api/workspace/projects/:id ─────────────────────────────────────
router.get('/projects/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const id = String(req.params.id || '');
    const project = await prisma.skillProject.findUnique({
      where: { id },
      include: { files: { orderBy: { path: 'asc' } } },
    });
    if (!project || project.userId !== req.user.id) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ success: true, project });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load project.' });
  }
});

// ─── POST /api/workspace/projects ────────────────────────────────────────
router.post('/projects', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }

    const existingCount = await prisma.skillProject.count({ where: { userId: req.user.id } });
    if (existingCount >= MAX_PROJECTS_PER_USER) {
      res.status(400).json({
        error: `Free workspace limit reached (${MAX_PROJECTS_PER_USER} projects). Delete an older project to create a new one.`,
      });
      return;
    }

    const { title, description, files } = req.body || {};
    const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : 'Untitled Python Project';
    const baseSlug = slugifyProject(cleanTitle);
    const collision = await prisma.skillProject.findUnique({
      where: { userId_slug: { userId: req.user.id, slug: baseSlug } },
      select: { id: true },
    });
    const finalSlug = collision ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const initialFilesInput =
      Array.isArray(files) && files.length > 0
        ? files
        : [
            {
              path: 'main.py',
              content: `# ${cleanTitle}\nprint("Hello from Abhiyantra Python Workspace!")\n`,
            },
            {
              path: 'README.md',
              content: `# ${cleanTitle}\n\nPython coding project built on Abhiyantra.\n`,
            },
          ];

    const validated = validateAndSanitizeFiles(initialFilesInput);
    if (validated.error) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const project = await prisma.skillProject.create({
      data: {
        userId: req.user.id,
        title: cleanTitle,
        slug: finalSlug,
        description: typeof description === 'string' ? description.trim().slice(0, 300) : null,
        language: 'python',
        files: {
          create: validated.files.map((f) => ({ path: f.path, content: f.content })),
        },
      },
      include: { files: { orderBy: { path: 'asc' } } },
    });

    res.status(201).json({ success: true, project });
  } catch (err: any) {
    console.error('POST /api/workspace/projects error:', err);
    res.status(500).json({ error: err?.message || 'Failed to create project.' });
  }
});

// ─── PUT /api/workspace/projects/:id ─────────────────────────────────────
router.put('/projects/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const id = String(req.params.id || '');
    const existing = await prisma.skillProject.findUnique({ where: { id }, select: { id: true, userId: true } });
    if (!existing || existing.userId !== req.user.id) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const { title, description, files } = req.body || {};
    const validated = files !== undefined ? validateAndSanitizeFiles(files) : null;
    if (validated && validated.error) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (validated) {
        await tx.skillProjectFile.deleteMany({ where: { projectId: id } });
      }
      return tx.skillProject.update({
        where: { id },
        data: {
          ...(typeof title === 'string' && title.trim() ? { title: title.trim().slice(0, 80) } : {}),
          ...(typeof description === 'string' ? { description: description.trim().slice(0, 300) } : {}),
          ...(validated
            ? {
                files: {
                  create: validated.files.map((f) => ({ path: f.path, content: f.content })),
                },
              }
            : {}),
        },
        include: { files: { orderBy: { path: 'asc' } } },
      });
    });

    res.json({ success: true, project: updated });
  } catch (err: any) {
    console.error('PUT /api/workspace/projects/:id error:', err);
    res.status(500).json({ error: err?.message || 'Failed to save project files.' });
  }
});

// ─── DELETE /api/workspace/projects/:id ──────────────────────────────────
router.delete('/projects/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const id = String(req.params.id || '');
    const existing = await prisma.skillProject.findUnique({ where: { id }, select: { userId: true } });
    if (!existing || existing.userId !== req.user.id) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    await prisma.skillProject.delete({ where: { id } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete project.' });
  }
});

// ─── POST /api/workspace/projects/:id/sync-github ────────────────────────
router.post('/projects/:id/sync-github', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const id = String(req.params.id || '');
    const project = await prisma.skillProject.findUnique({
      where: { id },
      include: { files: true },
    });
    if (!project || project.userId !== req.user.id) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    // Save incoming files in DB first if passed alongside sync
    let latestFiles: IncomingFile[] = project.files.map((f) => ({ path: f.path, content: f.content }));
    if (Array.isArray(req.body?.files) && req.body.files.length > 0) {
      const validated = validateAndSanitizeFiles(req.body.files);
      if (validated.error) {
        res.status(400).json({ error: validated.error });
        return;
      }
      latestFiles = validated.files;
      await prisma.$transaction(async (tx) => {
        await tx.skillProjectFile.deleteMany({ where: { projectId: id } });
        await tx.skillProjectFile.createMany({
          data: latestFiles.map((f) => ({ projectId: id, path: f.path, content: f.content })),
        });
      });
    }

    const ghCfg = getStudentGithubConfig();
    if (!ghCfg.isConfigured) {
      res.status(200).json({
        success: true,
        syncedToGithub: false,
        needsSetup: true,
        message:
          'Project saved in Abhiyantra Cloud DB! Auto GitHub Repo Sync will activate once GITHUB_STUDENTS_ORG and GITHUB_STUDENTS_TOKEN are added to server environment variables.',
      });
      return;
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { githubStudentRepo: true, name: true },
    });
    const repoSlug = dbUser?.githubStudentRepo || buildStudentRepoSlug(dbUser?.name || req.user.name, req.user.id);

    const ensured = await ensureStudentOrgRepo(ghCfg.org, ghCfg.token, repoSlug, req.user.name);
    if (!ensured.ok) {
      res.status(502).json({ error: ensured.error || 'Could not provision student GitHub repository.' });
      return;
    }

    if (!dbUser?.githubStudentRepo) {
      await prisma.user.update({
        where: { id: req.user.id },
        data: { githubStudentRepo: repoSlug },
      });
      invalidateLiveAuthUserCache(req.user.email);
    }

    const branch = project.githubBranch || 'main';
    const pushed = await commitProjectFilesToGitHub({
      org: ghCfg.org,
      token: ghCfg.token,
      repoName: repoSlug,
      branch,
      projectTitle: project.title,
      projectSlug: project.slug,
      files: latestFiles,
    });

    if (!pushed.ok) {
      res.status(502).json({ error: pushed.error || 'Failed to push project files to GitHub.' });
      return;
    }

    const updatedProject = await prisma.skillProject.update({
      where: { id },
      data: {
        githubRepoName: `${ghCfg.org}/${repoSlug}`,
        githubBranch: branch,
        lastSyncedAt: new Date(),
      },
      include: { files: { orderBy: { path: 'asc' } } },
    });

    res.json({
      success: true,
      syncedToGithub: true,
      repoFullName: `${ghCfg.org}/${repoSlug}`,
      folderUrl: pushed.commitUrl,
      project: updatedProject,
    });
  } catch (err: any) {
    console.error('POST /sync-github error:', err);
    res.status(500).json({ error: err?.message || 'GitHub sync failed.' });
  }
});

export default router;
