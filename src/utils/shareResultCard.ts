interface ShareCardOptions {
  studentName: string;
  testTitle: string;
  examLabel: string;
  score: number;
  maxMarks: number;
  accuracy: number;
  percentileBeat: number;
  streakDays?: number;
  levelTitle?: string;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function generateShareResultPng(opts: ShareCardOptions): Promise<Blob> {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.55, '#1e1b4b');
  bg.addColorStop(1, '#312e81');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Decorative glow circle
  const glow = ctx.createRadialGradient(840, 220, 20, 840, 220, 420);
  glow.addColorStop(0, 'rgba(79, 70, 229, 0.38)');
  glow.addColorStop(1, 'rgba(79, 70, 229, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Brand header
  ctx.fillStyle = '#a5b4fc';
  ctx.font = '800 32px Inter, system-ui, sans-serif';
  ctx.fillText('abhiyantra.in', 72, 108);

  // Exam badge pill
  roundRect(ctx, 72, 146, 300, 54, 27);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.font = '800 24px Inter, system-ui, sans-serif';
  ctx.fillText(opts.examLabel.toUpperCase(), 102, 182);

  // Student + test title
  const firstName = (opts.studentName || 'Student').trim().split(/\s+/)[0] || 'Student';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 46px Inter, system-ui, sans-serif';
  ctx.fillText(`${firstName}'s Test Result`, 72, 275);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 28px Inter, system-ui, sans-serif';
  const shortTitle = opts.testTitle.length > 52 ? `${opts.testTitle.slice(0, 49)}...` : opts.testTitle;
  ctx.fillText(shortTitle, 72, 326);

  // Score hero card
  roundRect(ctx, 72, 380, size - 144, 280, 32);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.fillText('NET SCORE', 116, 445);

  const scoreStr = Number.isInteger(opts.score) ? String(opts.score) : opts.score.toFixed(2);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 112px Inter, system-ui, sans-serif';
  ctx.fillText(scoreStr, 116, 566);
  const wScore = ctx.measureText(scoreStr).width;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 46px Inter, system-ui, sans-serif';
  ctx.fillText(` / ${opts.maxMarks}`, 124 + wScore, 566);

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '800 30px Inter, system-ui, sans-serif';
  ctx.fillText(`Outperformed ~${opts.percentileBeat}% of test-takers`, 116, 624);

  // 3 Mini KPI tiles
  const tiles = [
    { label: 'ACCURACY', val: `${opts.accuracy.toFixed(1)}%`, col: '#38bdf8' },
    { label: 'STREAK', val: `${opts.streakDays ?? 1} Days`, col: '#fb923c' },
    { label: 'LEVEL', val: opts.levelTitle || 'Challenger', col: '#c4b5fd' },
  ];
  const tileW = (size - 144 - 48) / 3;
  tiles.forEach((t, i) => {
    const tx = 72 + i * (tileW + 24);
    roundRect(ctx, tx, 700, tileW, 180, 24);
    ctx.fillStyle = 'rgba(15,23,42,0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.fillText(t.label, tx + 28, 756);

    ctx.fillStyle = t.col;
    ctx.font = '900 42px Inter, system-ui, sans-serif';
    ctx.fillText(t.val, tx + 28, 826);
  });

  // Footer CTA
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px Inter, system-ui, sans-serif';
  ctx.fillText('Practice free mocks & beat this score at abhiyantra.in', 72, 990);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not export PNG blob'));
    }, 'image/png');
  });
}

export async function shareResultCard(opts: ShareCardOptions): Promise<'shared' | 'downloaded'> {
  const blob = await generateShareResultPng(opts);
  const file = new File([blob], 'abhiyantra-result.png', { type: 'image/png' });
  const shareText = `Scored ${opts.score}/${opts.maxMarks} (${opts.accuracy.toFixed(1)}% accuracy) on ${opts.testTitle} at abhiyantra.in!`;

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: `${opts.examLabel} Result — Abhiyantra`,
        text: shareText,
        files: [file],
      });
      return 'shared';
    } catch {
      // User cancelled or fallback to download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'abhiyantra-result.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return 'downloaded';
}
