/**
 * Render highlight and erase strokes onto a transparent overlay canvas.
 * Uses normalized [0..1] coordinates so Host stage and Controller touchpad align 1:1.
 */
export function renderAnnotations(canvas, strokes = [], options = {}) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(1, Math.round(rect.width));
  const cssH = Math.max(1, Math.round(rect.height));
  const dpr = window.devicePixelRatio || 1;

  if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  if (!Array.isArray(strokes) || strokes.length === 0) return;

  const minDim = Math.min(cssW, cssH);
  const highlightWidth = Math.max(options.minHighlightWidth || 12, minDim * 0.036);
  const eraseWidth = Math.max(options.minEraseWidth || 18, minDim * 0.06);

  for (const stroke of strokes) {
    const pts = stroke && stroke.points;
    if (!Array.isArray(pts) || pts.length === 0) continue;

    const isErase = stroke.kind === 'erase';
    const lineWidth = isErase ? eraseWidth : highlightWidth;

    ctx.save();
    ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = isErase ? 'rgba(0, 0, 0, 1)' : 'rgba(250, 204, 21, 0.48)';
    ctx.fillStyle = ctx.strokeStyle;

    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x * cssW, pts[0].y * cssH, lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0].x * cssW, pts[0].y * cssH);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * cssW, pts[i].y * cssH);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'source-over';
}
