// Segmentación interactiva con MediaPipe MagicTouch (Apache-2.0). Corre en el navegador;
// el modelo y el runtime se sirven desde la propia app (public/models y public/mediapipe).
import type { InteractiveSegmenterLegacy } from "@mediapipe/tasks-vision";
import { encodeCutout, MASK_MAX_SIDE } from "./cutout";
import type { Cutout } from "./types";

let segmenterPromise: Promise<InteractiveSegmenterLegacy> | null = null;
let logFilterInstalled = false;

/**
 * El runtime de MediaPipe escribe sus mensajes informativos («INFO: Created TensorFlow Lite
 * XNNPACK delegate…», «W0000 …») con console.error, y el overlay de Next los muestra como
 * errores. Se filtran solo esos mensajes; cualquier otro error sigue saliendo igual.
 */
function quietMediapipeLogs() {
  if (logFilterInstalled) return;
  logFilterInstalled = true;
  const noise = /^(INFO:|[IW]\d{4} |Graph successfully started running|.*XNNPACK delegate)/;
  for (const level of ["error", "warn"] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      if (typeof args[0] === "string" && noise.test(args[0])) return;
      original(...args);
    };
  }
}

export function loadSegmenter(): Promise<InteractiveSegmenterLegacy> {
  quietMediapipeLogs();
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { FilesetResolver, InteractiveSegmenterLegacy } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      const create = (delegate: "GPU" | "CPU") =>
        InteractiveSegmenterLegacy.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/models/magic_touch.tflite", delegate },
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      // la GPU es varias veces más rápida; si el navegador no la permite, se usa la CPU
      try {
        return await create("GPU");
      } catch {
        return create("CPU");
      }
    })();
    segmenterPromise.catch(() => {
      segmenterPromise = null; // permite reintentar
    });
  }
  return segmenterPromise;
}

/**
 * Recorta el sujeto que está en (x, y) — coordenadas normalizadas 0..1 de la foto.
 * Devuelve la máscara reducida a MASK_MAX_SIDE y codificada, o null si no encontró nada.
 */
/** Precarga el recortador en segundo plano (cuando el navegador está libre) para que el primer recorte sea rápido. */
export function preloadSegmenter() {
  if (segmenterPromise || typeof window === "undefined") return;
  const start = () => void loadSegmenter().catch(() => undefined);
  if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 4000 });
  else setTimeout(start, 1500);
}

/** Lado mayor de la imagen que se le pasa al modelo: suficiente para una máscara de 512 px. */
const INPUT_MAX_SIDE = 640;

export async function segmentAt(img: HTMLImageElement, photoId: string, x: number, y: number): Promise<Cutout | null> {
  const seg = await loadSegmenter();
  // la foto se reduce antes de segmentar: menos píxeles que procesar, mismo resultado guardado
  const scaleIn = Math.min(1, INPUT_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const input = document.createElement("canvas");
  input.width = Math.max(1, Math.round(img.naturalWidth * scaleIn));
  input.height = Math.max(1, Math.round(img.naturalHeight * scaleIn));
  const ictx = input.getContext("2d")!;
  ictx.imageSmoothingQuality = "high";
  ictx.drawImage(img, 0, 0, input.width, input.height);
  const result = seg.segment(input, { keypoint: { x, y } });
  const mask = result.categoryMask;
  if (!mask) return null;
  const mw = mask.width, mh = mask.height;
  const values = mask.getAsUint8Array();
  // El sujeto es la clase que hay bajo el punto tocado (en MagicTouch suele ser 0 y el fondo 1)
  const kx = Math.min(mw - 1, Math.max(0, Math.round(x * (mw - 1))));
  const ky = Math.min(mh - 1, Math.max(0, Math.round(y * (mh - 1))));
  const fgValue = values[ky * mw + kx];
  const raw = new Uint8ClampedArray(mw * mh * 4);
  let count = 0;
  for (let i = 0; i < mw * mh; i++) {
    if (values[i] === fgValue) {
      raw[i * 4 + 3] = 255;
      count++;
    }
  }
  // si «el sujeto» ocupa casi toda la foto, el toque cayó en el fondo
  if (count > mw * mh * 0.92) {
    mask.close();
    result.close();
    return null;
  }
  mask.close();
  result.close();

  // reducir a la resolución guardada
  const scale = Math.min(1, MASK_MAX_SIDE / Math.max(mw, mh));
  const w = Math.max(1, Math.round(mw * scale)), h = Math.max(1, Math.round(mh * scale));
  const full = document.createElement("canvas");
  full.width = mw;
  full.height = mh;
  full.getContext("2d")!.putImageData(new ImageData(raw, mw, mh), 0, 0);
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const sctx = small.getContext("2d")!;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(full, 0, 0, w, h);
  const a = sctx.getImageData(0, 0, w, h).data;
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fg[i] = a[i * 4 + 3] >= 128 ? 1 : 0;
  fillHoles(fg, w, h);
  return encodeCutout(photoId, fg, w, h);
}

/** Rellena los huecos internos (ojos, sombras) que no tocan el borde de la foto. */
function fillHoles(fg: Uint8Array, w: number, h: number) {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (i: number) => {
    if (!fg[i] && !outside[i]) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  for (let i = 0; i < w * h; i++) if (!outside[i]) fg[i] = 1;
}
