// Dibujo en Canvas 2D. La vista previa y el PNG usan exactamente esta función.
import { getSticker } from "./cutout";
import {
  CANVAS_SIZES,
  COLORS,
  FONTS,
  type Board,
  type BackgroundId,
  type BoardElement,
  type ColorId,
  type FontId,
  type Format,
  type Photo,
  type Place,
} from "./types";

export type ImageState = HTMLImageElement | "loading" | "error";

export interface HitBox {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number; // radianes
}

export interface DrawOptions {
  photos: Map<string, Photo>;
  images: Map<string, ImageState>;
  selectedId?: string | null;
  /** radio de la manija en px del lienzo (depende del tamaño en pantalla) */
  handleRadius?: number;
  /** guías de la pantalla de bloqueo (solo en la vista previa, nunca en el PNG) */
  safeZones?: boolean;
}

/* ---------- utilidades ---------- */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const fontOf = (id: FontId) => FONTS.find((f) => f.id === id) ?? FONTS[0];
export const colorOf = (id: ColorId) => COLORS.find((c) => c.id === id) ?? COLORS[0];
export const cssFont = (id: FontId, px: number) => {
  const f = fontOf(id);
  return `${f.weight} ${Math.round(px * f.scale)}px ${f.family}`;
};

/** Contorno de papel cortado: rectángulo con bordes irregulares. */
function tornRect(ctx: CanvasRenderingContext2D, w: number, h: number, jitter: number, step: number, rnd: () => number) {
  const x0 = -w / 2, y0 = -h / 2;
  const j = () => (rnd() - 0.5) * 2 * jitter;
  ctx.beginPath();
  ctx.moveTo(x0 + j(), y0 + j());
  for (let x = x0 + step; x < x0 + w; x += step) ctx.lineTo(x, y0 + j());
  ctx.lineTo(x0 + w + j(), y0 + j());
  for (let y = y0 + step; y < y0 + h; y += step) ctx.lineTo(x0 + w + j(), y);
  ctx.lineTo(x0 + w + j(), y0 + h + j());
  for (let x = x0 + w - step; x > x0; x -= step) ctx.lineTo(x, y0 + h + j());
  ctx.lineTo(x0 + j(), y0 + h + j());
  for (let y = y0 + h - step; y > y0; y -= step) ctx.lineTo(x0 + j(), y);
  ctx.closePath();
}

/** Parte el texto en líneas que caben en maxWidth (respeta saltos de línea). */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth || !line) line = test;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Ajusta el tamaño de letra para que el texto quepa en maxLines; si no cabe, corta con «…». */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: FontId,
  maxWidth: number,
  maxLines: number,
  startPx: number,
  minPx: number,
): { lines: string[]; px: number } {
  let px = startPx;
  for (;;) {
    ctx.font = cssFont(font, px);
    const lines = wrapText(ctx, text, maxWidth);
    const tooWide = lines.some((l) => ctx.measureText(l).width > maxWidth);
    if ((lines.length <= maxLines && !tooWide) || px <= minPx) {
      if (lines.length > maxLines || tooWide) {
        const kept = lines.slice(0, maxLines);
        for (let i = 0; i < kept.length; i++) {
          let l = kept[i];
          const last = i === kept.length - 1 && lines.length > maxLines;
          if (ctx.measureText(l).width <= maxWidth && !last) continue;
          while (l.length > 1 && ctx.measureText(l + "…").width > maxWidth) l = l.slice(0, -1);
          kept[i] = l.trimEnd() + "…";
        }
        return { lines: kept, px };
      }
      return { lines, px };
    }
    px = Math.max(minPx, px * 0.92);
  }
}

/* ---------- fondo ---------- */

const bgCache = new Map<string, HTMLCanvasElement>();

interface PaperSpec {
  rgb: [number, number, number];
  grain: number;
  grainAlpha: number;
  fibers: number;
  fiberDark: string;
  fiberLight: string;
  vignette: string;
}

const PAPERS: Record<Exclude<BackgroundId, "blanco">, PaperSpec> = {
  carton: { rgb: [217, 197, 163], grain: 34, grainAlpha: 0.55, fibers: 700, fiberDark: "rgba(120,90,50,0.10)", fiberLight: "rgba(255,245,225,0.14)", vignette: "rgba(70,40,10,0.28)" },
  corcho: { rgb: [185, 138, 86], grain: 60, grainAlpha: 0.7, fibers: 0, fiberDark: "", fiberLight: "", vignette: "rgba(60,30,5,0.32)" },
  crema: { rgb: [243, 234, 216], grain: 14, grainAlpha: 0.5, fibers: 500, fiberDark: "rgba(150,120,80,0.07)", fiberLight: "rgba(255,255,255,0.25)", vignette: "rgba(120,90,40,0.16)" },
  cuadros: { rgb: [247, 245, 238], grain: 10, grainAlpha: 0.45, fibers: 200, fiberDark: "rgba(120,120,140,0.05)", fiberLight: "rgba(255,255,255,0.2)", vignette: "rgba(80,80,90,0.12)" },
  rosa: { rgb: [239, 207, 200], grain: 18, grainAlpha: 0.5, fibers: 500, fiberDark: "rgba(150,80,80,0.08)", fiberLight: "rgba(255,240,240,0.22)", vignette: "rgba(120,50,50,0.16)" },
  pizarra: { rgb: [47, 59, 55], grain: 22, grainAlpha: 0.6, fibers: 0, fiberDark: "", fiberLight: "", vignette: "rgba(0,0,0,0.35)" },
};

/** Papel de fondo con textura. Determinista para que vista previa y PNG coincidan. */
export function getBackground(format: Format, bg: BackgroundId = "carton"): HTMLCanvasElement {
  const key = `${format}:${bg}`;
  const cached = bgCache.get(key);
  if (cached) return cached;
  if (bg === "blanco") {
    // blanco puro, sin textura
    const { w, h } = CANVAS_SIZES[format];
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    bgCache.set(key, c);
    return c;
  }
  const spec = PAPERS[bg as Exclude<BackgroundId, "blanco">] ?? PAPERS.carton;
  const { w, h } = CANVAS_SIZES[format];
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const rnd = mulberry32(2027);
  const [r0, g0, b0] = spec.rgb;
  ctx.fillStyle = `rgb(${r0},${g0},${b0})`;
  ctx.fillRect(0, 0, w, h);

  // grano
  const gw = Math.round(w / 2), gh = Math.round(h / 2);
  const grain = document.createElement("canvas");
  grain.width = gw;
  grain.height = gh;
  const gctx = grain.getContext("2d")!;
  const img = gctx.createImageData(gw, gh);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = (rnd() - 0.5) * spec.grain;
    img.data[i] = r0 + v;
    img.data[i + 1] = g0 + v * 0.95;
    img.data[i + 2] = b0 + v * 0.85;
    img.data[i + 3] = 255;
  }
  gctx.putImageData(img, 0, 0);
  ctx.globalAlpha = spec.grainAlpha;
  ctx.drawImage(grain, 0, 0, w, h);
  ctx.globalAlpha = 1;

  if (bg === "corcho") {
    // gránulos de corcho: manchas claras y oscuras
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * w, y = rnd() * h, rad = 1 + rnd() * 4.5;
      ctx.fillStyle = rnd() > 0.55 ? `rgba(90,52,20,${0.18 + rnd() * 0.3})` : `rgba(235,190,130,${0.15 + rnd() * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rad, rad * (0.5 + rnd() * 0.6), rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (bg === "cuadros") {
    // hoja de cuaderno: cuadrícula azul y margen rojo
    const step = Math.min(w, h) / 22;
    ctx.strokeStyle = "rgba(90,130,190,0.30)";
    ctx.lineWidth = 1.5;
    for (let x = step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(210,70,70,0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(step * 2.5, 0);
    ctx.lineTo(step * 2.5, h);
    ctx.stroke();
  }

  if (bg === "pizarra") {
    // restos de tiza borrada
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w, y = rnd() * h, rad = 80 + rnd() * 260;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, "rgba(230,240,235,0.07)");
      g.addColorStop(1, "rgba(230,240,235,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }

  // fibras
  for (let i = 0; i < spec.fibers; i++) {
    const x = rnd() * w, y = rnd() * h, len = 8 + rnd() * 40, a = rnd() * Math.PI;
    ctx.strokeStyle = rnd() > 0.5 ? spec.fiberDark : spec.fiberLight;
    ctx.lineWidth = 0.6 + rnd() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  // viñeta
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, spec.vignette);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  bgCache.set(key, c);
  return c;
}

/* ---------- zona segura de la pantalla de bloqueo ---------- */

/** Fin de la zona de fecha y hora (fracción del alto) en una pantalla de bloqueo típica. */
export const SAFE_TOP = 0.2;
/** Inicio de la zona de accesos (linterna, cámara, barra de inicio). */
export const SAFE_BOTTOM = 0.92;

function drawSafeZones(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const k = Math.min(W, H) / 1080;
  const zones: [number, number, string][] = [
    [0.05, SAFE_TOP, "Aquí irá la hora"],
    [SAFE_BOTTOM, 0.985, "Accesos del celular"],
  ];
  ctx.save();
  for (const [y0, y1, label] of zones) {
    const x = W * 0.04, y = H * y0, w = W * 0.92, h = H * (y1 - y0), r = 28 * k;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fill();
    ctx.setLineDash([16 * k, 12 * k]);
    ctx.lineWidth = 3 * k;
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 4 * k;
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.font = `600 ${Math.round(26 * k)}px "Archivo Variable", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 6 * k;
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.strokeText(label, W / 2, y + h / 2);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillText(label, W / 2, y + h / 2);
  }
  ctx.restore();
}

/* ---------- distribución automática ---------- */

const GRID: Record<Format, (n: number) => [cols: number, rows: number]> = {
  vertical: (n) => (n <= 1 ? [1, 1] : n === 2 ? [1, 2] : n <= 4 ? [2, 2] : n <= 6 ? [2, 3] : [3, 3]),
  horizontal: (n) => (n <= 1 ? [1, 1] : n <= 4 ? [n, 1] : n <= 6 ? [3, 2] : n <= 8 ? [4, 2] : [5, 2]),
};

/** Posición por defecto de la tarjeta i de n (rejilla con un poco de desorden de collage). */
export function autoPlace(format: Format, index: number, count: number, seed: number, lockSpace = false): Place {
  const { w: W, h: H } = CANVAS_SIZES[format];
  const rnd = mulberry32(seed + (format === "vertical" ? 11 : 23));
  const n = Math.max(1, count);
  const [cols, rows] = GRID[format](n);
  // con «espacio para la hora» se deja libre la zona del reloj (arriba) y la de los accesos (abajo)
  const reserve = format === "vertical" && lockSpace;
  const top = format === "vertical" ? (reserve ? SAFE_TOP + 0.115 : 0.2) : 0.22;
  const bottom = reserve ? SAFE_BOTTOM - 0.01 : 0.975;
  const area = { x: 0.035 * W, y: top * H, w: 0.93 * W, h: (bottom - top) * H };
  const cellW = area.w / cols, cellH = area.h / rows;
  const row = Math.floor(index / cols) % rows;
  const inRow = Math.min(cols, n - row * cols);
  const col = index % cols;
  const offsetX = ((cols - inRow) * cellW) / 2;
  const cellAspect = cellH / cellW;
  const aspect = Math.min(1.3, Math.max(0.72, cellAspect * 0.95));
  const cardW = Math.min(cellW * 0.9, (cellH * 0.86) / aspect);
  const cx = area.x + offsetX + cellW * (col + 0.5) + (rnd() - 0.5) * cellW * 0.06;
  const cy = area.y + cellH * (row + 0.5) + (rnd() - 0.5) * cellH * 0.05;
  return { x: cx / W, y: cy / H, w: cardW / W, aspect, rot: (rnd() - 0.5) * 9 };
}

export function titlePlace(format: Format, lockSpace = false): Place {
  const y = format === "vertical" ? (lockSpace ? SAFE_TOP + 0.06 : 0.095) : 0.11;
  return { x: 0.5, y, w: 0, aspect: 0, rot: -1.5 };
}

export function loosePlace(format: Format, seed: number): Place {
  const rnd = mulberry32(seed);
  return {
    x: 0.5 + (rnd() - 0.5) * 0.2,
    y: 0.55 + (rnd() - 0.5) * 0.2,
    w: format === "vertical" ? 0.42 : 0.24,
    aspect: 0.8,
    rot: (rnd() - 0.5) * 10,
  };
}

/* ---------- elementos ---------- */

/**
 * Dibuja la foto cubriendo el área. Con encuadre, el centro (x, y en 0..1 de la foto) y el zoom
 * deciden qué parte se ve; nunca deja huecos (el centro se ajusta a los bordes).
 */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  crop?: { x: number; y: number; zoom: number },
) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const s = Math.max(w / iw, h / ih) * Math.max(1, crop?.zoom ?? 1);
  const sw = w / s, sh = h / s;
  const cx = (crop?.x ?? 0.5) * iw, cy = (crop?.y ?? 0.5) * ih;
  const sx = Math.min(iw - sw, Math.max(0, cx - sw / 2));
  const sy = Math.min(ih - sh, Math.max(0, cy - sh / 2));
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/** Tarjeta rectangular: papel rasgado con sombra y la foto encima. */
function drawPaperPhoto(
  ctx: CanvasRenderingContext2D,
  el: BoardElement & { kind: "goal" | "photo" },
  w: number,
  h: number,
  margin: number,
  k: number,
  rnd: () => number,
  img: ImageState | undefined,
) {
  // papel con sombra
  ctx.save();
  ctx.shadowColor = "rgba(45,28,10,0.38)";
  ctx.shadowBlur = 22 * k;
  ctx.shadowOffsetX = 4 * k;
  ctx.shadowOffsetY = 9 * k;
  tornRect(ctx, w, h, margin * 0.35, Math.max(6, w / 30), rnd);
  ctx.fillStyle = "#f8f4ea";
  ctx.fill();
  ctx.restore();

  // foto (recortada con tijera: borde apenas irregular)
  const pw = w - margin * 2, ph = h - margin * 2;
  ctx.save();
  tornRect(ctx, pw, ph, margin * 0.12, Math.max(10, w / 18), rnd);
  ctx.clip();
  if (img instanceof HTMLImageElement) {
    drawCover(ctx, img, -pw / 2, -ph / 2, pw, ph, el.crop && el.crop.photoId === el.photoId ? el.crop : undefined);
    // tono de papel impreso
    ctx.fillStyle = "rgba(255,236,205,0.10)";
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  } else {
    // foto ausente o con error: fondo de color; el texto de la meta va encima en la etiqueta
    const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
    g.addColorStop(0, "#e9b04a");
    g.addColorStop(1, "#b8361f");
    ctx.fillStyle = g;
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    if (el.kind === "photo" || !el.text.trim()) {
      ctx.fillStyle = "rgba(255,248,239,0.9)";
      ctx.font = `600 ${Math.round(w * 0.06)}px "Archivo Variable", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(img === "loading" ? "Cargando…" : "Sin foto", 0, 0);
    }
  }
  ctx.restore();
}

/* ---------- caché de tarjetas ----------
 * Cada tarjeta (papel, foto, silueta y etiqueta) se pinta una vez en un lienzo aparte; en cada
 * cuadro solo se recoloca y gira. Arrastrar deja de redibujar bordes, sombras y textos.
 * La vista previa y el PNG usan este mismo camino, así que siempre coinciden. */
const cardCache = new Map<string, HTMLCanvasElement>();
const CARD_CACHE_MAX = 48;

function cardKey(el: BoardElement & { kind: "goal" | "photo" }, w: number, h: number, k: number, img: ImageState | undefined, labelFont: FontId): string {
  const imgState = img instanceof HTMLImageElement ? img.src : String(img);
  const c = el.cutout && el.cutout.photoId === el.photoId ? `${el.cutout.bits.length}:${el.cutout.bbox.join(",")}` : "";
  const cr = el.crop && el.crop.photoId === el.photoId ? `${el.crop.x.toFixed(4)},${el.crop.y.toFixed(4)},${el.crop.zoom.toFixed(3)}` : "";
  const label = el.kind === "goal" ? `${el.text}|${el.showLabel}` : (el.text ?? "");
  // si la fuente aún no cargó, la etiqueta se vuelve a pintar cuando llegue
  const fontReady = typeof document !== "undefined" && document.fonts ? document.fonts.check(cssFont(labelFont, 20)) : true;
  return [el.seed, w.toFixed(1), h.toFixed(1), k, el.photoId, imgState, c, cr, label, labelFont, el.color, el.plain, fontReady].join("|");
}

/** Tarjeta de foto como recorte de revista: papel, foto y (si es meta) etiqueta con el texto. */
function drawCard(ctx: CanvasRenderingContext2D, el: BoardElement & { kind: "goal" | "photo" }, place: Place, W: number, H: number, opts: DrawOptions): HitBox {
  const k = Math.min(W, H) / 1080;
  const photo = el.photoId ? opts.photos.get(el.photoId) : undefined;
  const img = photo ? opts.images.get(photo.id) : undefined;
  // silueta recortada: solo si pertenece a la foto actual y la foto cargó
  const sticker = img instanceof HTMLImageElement && el.cutout && el.cutout.photoId === el.photoId ? getSticker(img, el.cutout) : null;
  const w = place.w * W;
  const h = sticker ? w * (sticker.height / sticker.width) : w * place.aspect;
  const cx = place.x * W, cy = place.y * H, rot = (place.rot * Math.PI) / 180;
  const margin = sticker ? Math.max(4, w * 0.02) : Math.max(6, w * 0.035);
  const labelFont = el.font ?? "anton";

  const key = cardKey(el, w, h, k, img, labelFont);
  let bitmap = cardCache.get(key);
  if (bitmap) {
    cardCache.delete(key); // se mueve al final (más reciente)
  } else {
    const pad = Math.ceil(44 * k + w * 0.06); // espacio para sombras y etiquetas que sobresalen
    bitmap = document.createElement("canvas");
    bitmap.width = Math.ceil(w + pad * 2);
    bitmap.height = Math.ceil(h + pad * 2);
    const c = bitmap.getContext("2d")!;
    c.translate(bitmap.width / 2, bitmap.height / 2);
    paintCard(c, el, w, h, margin, k, img, sticker, labelFont);
    while (cardCache.size >= CARD_CACHE_MAX) cardCache.delete(cardCache.keys().next().value!);
  }
  cardCache.set(key, bitmap);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  ctx.restore();
  return { id: el.id, cx, cy, w, h, rot };
}

/** Pinta la tarjeta centrada en el origen (sin posición ni giro). */
function paintCard(
  ctx: CanvasRenderingContext2D,
  el: BoardElement & { kind: "goal" | "photo" },
  w: number,
  h: number,
  margin: number,
  k: number,
  img: ImageState | undefined,
  sticker: HTMLCanvasElement | null,
  labelFont: FontId,
) {
  const rnd = mulberry32(el.seed);
  if (sticker) {
    ctx.save();
    ctx.shadowColor = "rgba(45,28,10,0.42)";
    ctx.shadowBlur = 18 * k;
    ctx.shadowOffsetX = 4 * k;
    ctx.shadowOffsetY = 8 * k;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(sticker, -w / 2, -h / 2, w, h);
    ctx.restore();
  } else {
    drawPaperPhoto(ctx, el, w, h, margin, k, rnd, img);
  }

  // la etiqueta se puede ocultar, salvo si la foto falló (así el propósito sigue visible)
  // etiqueta: la de un propósito (se puede ocultar, salvo si la foto falló) o el texto opcional de una foto
  const labelText = (el.kind === "goal" ? el.text : (el.text ?? "")).trim();
  const labelVisible = el.kind === "goal" ? el.showLabel !== false || !(img instanceof HTMLImageElement) : labelText.length > 0;
  if (labelVisible && labelText) {
    const color = colorOf(el.color ?? "papel");
    const maxW = w * 0.86;
    const pad = Math.max(10, w * 0.035);
    const { lines, px } = fitText(ctx, labelText, labelFont, maxW - pad * 2, 3, Math.max(20, w * 0.085), Math.max(14, w * 0.045));
    ctx.font = cssFont(labelFont, px);
    const lh = px * fontOf(labelFont).scale * 1.12;
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const sw = Math.min(maxW, textW + pad * 2);
    const sh = lines.length * lh + pad * 1.2;
    const sy = h / 2 - sh / 2 - margin * 0.2 - h * 0.04;
    ctx.save();
    ctx.translate((rnd() - 0.5) * w * 0.05, sy);
    ctx.rotate(((rnd() - 0.5) * 4 * Math.PI) / 180);
    if (el.plain) {
      lines.forEach((l, i) => drawPlainLine(ctx, l, 0, (i - (lines.length - 1) / 2) * lh + px * 0.04, color.bg, k));
    } else {
      ctx.save();
      ctx.shadowColor = "rgba(30,18,6,0.35)";
      ctx.shadowBlur = 8 * k;
      ctx.shadowOffsetY = 3 * k;
      tornRect(ctx, sw, sh, 2 * k, Math.max(6, sw / 24), rnd);
      ctx.fillStyle = color.bg;
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = color.fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * lh + px * 0.04));
    }
    ctx.restore();
  }

}

/** Letras sin fondo: el color elegido con una sombra suave para que se lean sobre fotos y papel. */
function drawPlainLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, k: number) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const light = isLight(fill);
  ctx.shadowColor = light ? "rgba(20,12,4,0.7)" : "rgba(255,250,240,0.55)";
  ctx.shadowBlur = 10 * k;
  ctx.shadowOffsetY = 2 * k;
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/** Texto libre: cada línea es una tira de papel recortada (o solo letras si es «sin fondo»). */
function drawText(ctx: CanvasRenderingContext2D, el: BoardElement & { kind: "text" }, place: Place, W: number, H: number): HitBox {
  const rnd = mulberry32(el.seed);
  const k = Math.min(W, H) / 1080;
  const color = colorOf(el.color);
  const cx = place.x * W, cy = place.y * H, rot = (place.rot * Math.PI) / 180;
  const px = el.size;
  const pad = px * 0.28;
  const { lines } = fitText(ctx, el.text.trim() || "Texto", el.font, W * 0.86 - pad * 2, 6, px, px);
  ctx.font = cssFont(el.font, px);
  const lh = px * fontOf(el.font).scale * 1.3;
  const widths = lines.map((l) => ctx.measureText(l).width + pad * 2);
  const totalH = lines.length * lh;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  lines.forEach((line, i) => {
    const y = -totalH / 2 + lh * (i + 0.5);
    const sw = widths[i], sh = lh * 0.96;
    ctx.save();
    ctx.translate((rnd() - 0.5) * px * 0.3, y);
    ctx.rotate(((rnd() - 0.5) * 3 * Math.PI) / 180);
    if (el.plain) {
      drawPlainLine(ctx, line, 0, px * 0.05, color.bg, k);
    } else {
      ctx.save();
      ctx.shadowColor = "rgba(30,18,6,0.32)";
      ctx.shadowBlur = 8 * k;
      ctx.shadowOffsetY = 3 * k;
      tornRect(ctx, sw, sh, 2.2 * k, Math.max(6, sh / 3), rnd);
      ctx.fillStyle = color.bg;
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = color.fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(line, 0, px * 0.05);
    }
    ctx.restore();
  });
  ctx.restore();
  return { id: el.id, cx, cy, w: Math.max(...widths) + px * 0.3, h: totalH, rot };
}

/** Esquina inferior derecha del marco de selección (donde va la manija de tamaño). */
export function handlePoint(box: HitBox, k: number): { x: number; y: number } {
  const lx = box.w / 2 + 10 * k, ly = box.h / 2 + 10 * k;
  return {
    x: box.cx + lx * Math.cos(box.rot) - ly * Math.sin(box.rot),
    y: box.cy + lx * Math.sin(box.rot) + ly * Math.cos(box.rot),
  };
}

function drawSelection(ctx: CanvasRenderingContext2D, box: HitBox, k: number, handleRadius: number) {
  ctx.save();
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.rot);
  ctx.setLineDash([14 * k, 10 * k]);
  ctx.lineWidth = 4 * k;
  ctx.strokeStyle = "#b8361f";
  ctx.strokeRect(-box.w / 2 - 10 * k, -box.h / 2 - 10 * k, box.w + 20 * k, box.h + 20 * k);
  ctx.restore();

  // manija para ampliar o reducir
  const p = handlePoint(box, k);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(box.rot);
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = handleRadius * 0.4;
  ctx.beginPath();
  ctx.arc(0, 0, handleRadius, 0, Math.PI * 2);
  ctx.fillStyle = "#b8361f";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = handleRadius * 0.18;
  ctx.strokeStyle = "#fff8ef";
  ctx.stroke();
  // flecha diagonal ↖↘
  const a = handleRadius * 0.45, t = handleRadius * 0.22;
  ctx.lineWidth = handleRadius * 0.16;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-a, -a);
  ctx.lineTo(a, a);
  ctx.moveTo(-a, -a + t * 1.4);
  ctx.lineTo(-a, -a);
  ctx.lineTo(-a + t * 1.4, -a);
  ctx.moveTo(a, a - t * 1.4);
  ctx.lineTo(a, a);
  ctx.lineTo(a - t * 1.4, a);
  ctx.stroke();
  ctx.restore();
}

/** Dibuja el cuadro completo y devuelve las zonas tocables (de abajo hacia arriba). */
export function drawBoard(ctx: CanvasRenderingContext2D, board: Board, format: Format, opts: DrawOptions, placeOf: (el: BoardElement) => Place): HitBox[] {
  const { w: W, h: H } = CANVAS_SIZES[format];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(getBackground(format, board.background), 0, 0);
  const boxes: HitBox[] = [];
  const ordered = [...board.elements].sort((a, b) => a.z - b.z);
  for (const el of ordered) {
    const place = placeOf(el);
    boxes.push(el.kind === "text" ? drawText(ctx, el, place, W, H) : drawCard(ctx, el, place, W, H, opts));
  }
  const sel = opts.selectedId ? boxes.find((b) => b.id === opts.selectedId) : undefined;
  if (opts.safeZones && board.lockSpace && format === "vertical") drawSafeZones(ctx, W, H);
  if (sel) drawSelection(ctx, sel, Math.min(W, H) / 1080, opts.handleRadius ?? 24);
  return boxes;
}

export function hitTest(boxes: HitBox[], x: number, y: number): string | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    const dx = x - b.cx, dy = y - b.cy;
    const lx = dx * Math.cos(-b.rot) - dy * Math.sin(-b.rot);
    const ly = dx * Math.sin(-b.rot) + dy * Math.cos(-b.rot);
    if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b.id;
  }
  return null;
}

/* ---------- carga de recursos ---------- */

/** Fuentes que usa un cuadro (las demás solo se descargan si alguien las elige). */
export function fontsOf(board: Board): FontId[] {
  const ids = new Set<FontId>();
  for (const e of board.elements) {
    if (e.kind === "text") ids.add(e.font);
    else if (e.kind === "goal" || (e.text ?? "").trim()) ids.add(e.font ?? "anton");
  }
  return [...ids];
}

/** Carga solo las fuentes pedidas (por defecto, todas). */
export async function ensureFonts(ids: FontId[] = FONTS.map((f) => f.id)): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(ids.map((id) => document.fonts.load(cssFont(id, 40), "Añé2027").catch(() => undefined)));
}
