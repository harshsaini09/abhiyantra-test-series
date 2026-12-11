import { prisma } from '../db.js';
import { syncAnnouncementForScheduledTest } from '../lib/announcementSync.js';

async function run() {
  const tests = await prisma.publishedTest.findMany({
    where: { isOfficial: true, opensAt: { not: null } },
    orderBy: { opensAt: 'asc' },
    select: {
      id: true,
      title: true,
      description: true,
      subject: true,
      examCategory: true,
      gatePaper: true,
      academicClass: true,
      durationMinutes: true,
      totalMarks: true,
      requiresAnswerSheet: true,
      creatorId: true,
      opensAt: true,
    },
  });

  console.log('Found scheduled official tests:', tests.length);
  for (const t of tests) {
    await syncAnnouncementForScheduledTest(t);
    console.log('Synced:', t.examCategory, t.gatePaper || '-', t.title, t.opensAt?.toISOString());
  }

  const linkedAnns = await prisma.academicAnnouncement.findMany({
    where: { linkedTestId: { not: null } },
    include: { linkedTest: { select: { examCategory: true, gatePaper: true, academicClass: true } } },
  });
  let fixedCount = 0;
  for (const a of linkedAnns) {
    if (!a.linkedTest) continue;
    const expectedTrack =
      a.linkedTest.examCategory === 'GATE'
        ? 'GATE'
        : a.linkedTest.examCategory === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : 'BOARDS';
    if (a.targetTrack !== expectedTrack) {
      await prisma.academicAnnouncement.update({
        where: { id: a.id },
        data: {
          targetTrack: expectedTrack,
          gatePaper: expectedTrack === 'GATE' ? a.linkedTest.gatePaper || 'ALL' : null,
          targetClass: expectedTrack === 'BOARDS' ? a.linkedTest.academicClass || 'ALL' : 'ALL',
        },
      });
      fixedCount++;
    }
  }
  console.log('Fixed mismatched linked announcement tracks:', fixedCount);
  await prisma.$disconnect();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
