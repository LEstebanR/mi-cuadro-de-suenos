// Web Worker del recorte (MediaPipe MagicTouch, Apache-2.0). JavaScript plano para que el
// navegador lo cargue tal cual; usa la variante de módulo del runtime, pensada para workers.
import { FilesetResolver, InteractiveSegmenterLegacy } from "/mediapipe/vision_bundle.mjs";

let segmenter = null;

function load() {
  if (!segmenter) {
    segmenter = (async () => {
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe", true);
      const create = (delegate) =>
        InteractiveSegmenterLegacy.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/models/magic_touch.tflite", delegate },
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      let seg;
      try {
        seg = await create("GPU");
      } catch {
        seg = await create("CPU");
      }
      // calentamiento: la primera segmentación prepara la GPU y tarda varios segundos;
      // se hace aquí, en segundo plano, para que el primer recorte real sea rápido
      try {
        const warm = new OffscreenCanvas(64, 64);
        warm.getContext("2d").fillRect(16, 16, 32, 32);
        const bmp = warm.transferToImageBitmap();
        const r = seg.segment(bmp, { keypoint: { x: 0.5, y: 0.5 } });
        r.categoryMask?.close();
        r.close();
        bmp.close();
      } catch {
        /* si el calentamiento falla, el primer recorte solo tardará más */
      }
      return seg;
    })();
    segmenter.catch(() => {
      segmenter = null;
    });
  }
  return segmenter;
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    const seg = await load();
    if (msg.type === "load") {
      self.postMessage({ id: msg.id, ok: true });
      return;
    }
    const result = seg.segment(msg.bitmap, { keypoint: { x: msg.x, y: msg.y } });
    msg.bitmap.close();
    const mask = result.categoryMask;
    if (!mask) throw new Error("sin máscara");
    const values = mask.getAsUint8Array().slice();
    const w = mask.width, h = mask.height;
    mask.close();
    result.close();
    self.postMessage({ id: msg.id, ok: true, w, h, values }, { transfer: [values.buffer] });
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String(err) });
  }
};
