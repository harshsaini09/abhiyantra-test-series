import { prisma } from '../db.js';
import { getIstDateKey } from '../lib/announcementSchedule.js';

function toIst6Pm(dateInput: Date | string): Date | null {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const dateKey = d.toISOString().slice(0, 10);
  const parsed = new Date(`${dateKey}T18:00:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toIst6PmFromOpensAt(opensAt: Date): Date | null {
  const istKey = getIstDateKey(opensAt);
  if (!istKey) return null;
  const parsed = new Date(`${istKey}T18:00:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function main() {
  if (!prisma) {
    console.error('Database not configured.');
    process.exit(1);
  }
  const dryRun = process.argv.includes('--dry-run');

  const anns = await prisma.academicAnnouncement.findMany({
    where: {
      OR: [
        { targetTrack: 'BOARDS', targetClass: 'CLASS_12' },
        { linkedTest: { academicClass: 'CLASS_12' } },
      ],
    },
    include: {
      linkedTest: {
        select: { id: true, title: true, academicClass: true, opensAt: true },
      },
    },
    orderBy: { scheduledDate: 'asc' },
  });

  console.log(`Found ${anns.length} Class 12 announcements (dryRun=${dryRun}):`);
  let updatedCount = 0;

  for (const a of anns) {
    const closesAt = a.linkedTest?.opensAt
      ? toIst6PmFromOpensAt(a.linkedTest.opensAt)
      : a.scheduledDate
      ? toIst6Pm(a.scheduledDate)
      : null;

    if (!closesAt) {
      console.log(`- [SKIP - no date] ${a.id}: ${a.title}`);
      continue;
    }

    const closesIso = closesAt.toISOString();
    console.log(
      `- [${dryRun ? 'WOULD SET' : 'UPDATING'}] ${a.title} | targetClass=${a.targetClass} | scheduledDate=${a.scheduledDate?.toISOString() ?? 'null'} | opensAt=${a.linkedTest?.opensAt?.toISOString() ?? 'null'} -> closesAt=${closesIso}`
    );

    if (!dryRun) {
      await prisma.academicAnnouncement.update({
        where: { id: a.id },
        data: { closesAt },
      });
      updatedCount++;
    }
  }

  console.log(dryRun ? 'Dry-run complete.' : `Updated ${updatedCount} Class 12 schedule records to 6:00 PM IST.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => process.exit(0));
