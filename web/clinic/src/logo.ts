// The clinic's own logo for the prescription letterhead: it prints white on navy, so whatever colour it has is turned
// white here, its empty margins are trimmed, and it is kept small (a PNG with a transparent background).
export type LogoResult = { ok: string } | { error: 'type' | 'background' | 'empty' | 'read' };

const Types = ['image/png', 'image/webp', 'image/svg+xml'];

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('read')); };
    img.src = url;
  });
}

/** Pure part (tested): whiten every pixel, keep its transparency, and find the drawn area. Null when there is no background. */
export function whitenPixels(px: Uint8ClampedArray, w: number, h: number): { x: number; y: number; w: number; h: number } | null | 'empty' {
  let clear = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = px[i + 3];
      px[i] = 255; px[i + 1] = 255; px[i + 2] = 255;
      if (a < 16) { clear++; continue; }
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return 'empty';
  if (clear < w * h * 0.05) return null; // nearly every pixel is opaque: the image has a background
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

export async function whiteLogo(file: File): Promise<LogoResult> {
  if (!Types.includes(file.type)) return { error: 'type' };
  let img: HTMLImageElement;
  try { img = await load(file); } catch { return { error: 'read' }; }
  const nw = img.naturalWidth || 512, nh = img.naturalHeight || 512;
  const k = Math.min(1, 1200 / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * k)), h = Math.max(1, Math.round(nh * k));
  const a = document.createElement('canvas');
  a.width = w; a.height = h;
  const ca = a.getContext('2d', { willReadFrequently: true });
  if (!ca) return { error: 'read' };
  ca.drawImage(img, 0, 0, w, h);
  const data = ca.getImageData(0, 0, w, h);
  const box = whitenPixels(data.data, w, h);
  if (box === 'empty') return { error: 'empty' };
  if (box === null) return { error: 'background' };
  ca.putImageData(data, 0, 0);
  for (const side of [360, 240, 160]) {
    const s = Math.min(1, side / Math.max(box.w, box.h));
    const b = document.createElement('canvas');
    b.width = Math.max(1, Math.round(box.w * s)); b.height = Math.max(1, Math.round(box.h * s));
    const cb = b.getContext('2d');
    if (!cb) return { error: 'read' };
    cb.imageSmoothingQuality = 'high';
    cb.drawImage(a, box.x, box.y, box.w, box.h, 0, 0, b.width, b.height);
    const url = b.toDataURL('image/png');
    if (url.length <= 85_000) return { ok: url };
  }
  return { error: 'read' };
}
