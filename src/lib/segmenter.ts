// Segmentación interactiva con MediaPipe MagicTouch (Apache-2.0). Corre en el navegador;
// el modelo y el runtime se sirven desde la propia app (public/models y public/mediapipe).
// Se ejecuta en un Web Worker para no congelar la interfaz; si el navegador no puede, en el hilo principal.
import type { InteractiveSegmenterLegacy } from "@mediapipe/tasks-vision";
import { encodeCutout, MASK_MAX_SIDE } from "./cutout";
import type { Cutout } from "./types";

/** Lado mayor de la imagen que se le pasa al modelo: suficiente para una máscara de 512 px. */
const INPUT_MAX_SIDE = 640;

type MaskResult = { w: number; h: number; values: Uint8Array };

/* ---------- consola: el runtime escribe avisos informativos como errores ---------- */
let logFilterInstalled = false;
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

/* ---------- worker ---------- */
let worker: Worker | null = null;
let workerBroken = false;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === "undefined") return null;
  if (!worker) {
    try {
      worker = new Worker("/segment-worker.mjs", { type: "module" });
      worker.onmessage = (e) => {
        const p = pending.get(e.data.id);
        if (!p) return;
        pending.delete(e.data.id);
        if (e.data.ok) p.resolve(e.data);
        else p.reject(new Error(e.data.error));
      };
      worker.onerror = () => failWorker();
    } catch {
      failWorker();
    }
  }
  return worker;
}

function failWorker() {
  workerBroken = true;
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(new Error("worker"));
  pending.clear();
}

function callWorker<T>(msg: { type: string; [k: string]: unknown }, transfer: Transferable[] = []): Promise<T> {
  const w = getWorker();
  if (!w) return Promise.reject(new Error("worker"));
  const id = nextId++;
  // si el worker no contesta a tiempo, se usa el hilo principal (el recorte nunca se queda colgado)
  const limit = msg.type === "load" ? 30000 : 10000;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("worker: sin respuesta"));
    }, limit);
    pending.set(id, {
      resolve: (v) => {
        clearTimeout(timer);
        (resolve as (v: unknown) => void)(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    w.postMessage({ ...msg, id }, transfer);
  });
}

/* ---------- respaldo en el hilo principal ---------- */
let mainSegmenter: Promise<InteractiveSegmenterLegacy> | null = null;
function loadMain(): Promise<InteractiveSegmenterLegacy> {
  quietMediapipeLogs();
  if (!mainSegmenter) {
    mainSegmenter = (async () => {
      const { FilesetResolver, InteractiveSegmenterLegacy } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      const create = (delegate: "GPU" | "CPU") =>
        InteractiveSegmenterLegacy.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/models/magic_touch.tflite", delegate },
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      try {
        return await create("GPU");
      } catch {
        return create("CPU");
      }
    })();
    mainSegmenter.catch(() => {
      mainSegmenter = null;
    });
  }
  return mainSegmenter;
}

async function segmentMain(input: HTMLCanvasElement, x: number, y: number): Promise<MaskResult | null> {
  const seg = await loadMain();
  const result = seg.segment(input, { keypoint: { x, y } });
  const mask = result.categoryMask;
  if (!mask) return null;
  const out = { w: mask.width, h: mask.height, values: mask.getAsUint8Array().slice() };
  mask.close();
  result.close();
  return out;
}

/* ---------- API ---------- */
let loadPromise: Promise<unknown> | null = null;

/** Prepara el recortador (descarga el modelo y el runtime). */
export function loadSegmenter(): Promise<unknown> {
  if (!loadPromise) {
    loadPromise = callWorker({ type: "load" }).catch(() => {
      failWorker();
      return loadMain();
    });
    loadPromise.catch(() => {
      loadPromise = null;
    });
  }
  return loadPromise;
}

/** Precarga el recortador en segundo plano (cuando el navegador está libre) para que el primer recorte sea rápido. */
export function preloadSegmenter() {
  if (loadPromise || typeof window === "undefined") return;
  const start = () => void loadSegmenter().catch(() => undefined);
  if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 4000 });
  else setTimeout(start, 1500);
}

/**
 * Recorta el sujeto que está en (x, y) — coordenadas normalizadas 0..1 de la foto.
 * Devuelve la máscara reducida a MASK_MAX_SIDE y codificada, o null si no encontró nada.
 */
export async function segmentAt(img: HTMLImageElement, photoId: string, x: number, y: number): Promise<Cutout | null> {
  await loadSegmenter();
  // la foto se reduce antes de segmentar: menos píxeles que procesar, mismo resultado guardado
  const scaleIn = Math.min(1, INPUT_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const input = document.createElement("canvas");
  input.width = Math.max(1, Math.round(img.naturalWidth * scaleIn));
  input.height = Math.max(1, Math.round(img.naturalHeight * scaleIn));
  const ictx = input.getContext("2d")!;
  ictx.imageSmoothingQuality = "high";
  ictx.drawImage(img, 0, 0, input.width, input.height);

  let res: MaskResult | null;
  if (!workerBroken && worker) {
    try {
      const bitmap = await createImageBitmap(input);
      res = await callWorker<MaskResult>({ type: "segment", bitmap, x, y }, [bitmap]);
    } catch {
      failWorker();
      res = await segmentMain(input, x, y);
    }
  } else {
    res = await segmentMain(input, x, y);
  }
  if (!res) return null;
  return maskToCutout(res, photoId, x, y);
}

function maskToCutout({ w: mw, h: mh, values }: MaskResult, photoId: string, x: number, y: number): Cutout | null {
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
  if (count > mw * mh * 0.92) return null;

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
