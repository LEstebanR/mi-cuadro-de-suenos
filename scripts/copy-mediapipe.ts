// Copia el runtime WASM de MediaPipe a public/ para servirlo desde la propia app (sin CDN).
import { cpSync, existsSync, mkdirSync } from "node:fs";
const src = "node_modules/@mediapipe/tasks-vision/wasm";
const dest = "public/mediapipe";
if (!existsSync(src)) throw new Error("Falta @mediapipe/tasks-vision: ejecuta bun install");
mkdirSync(dest, { recursive: true });
// runtime clásico (hilo principal) y variante de módulo (para el Web Worker del recorte)
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm", "vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"]) {
  cpSync(`${src}/${f}`, `${dest}/${f}`);
}
cpSync("node_modules/@mediapipe/tasks-vision/vision_bundle.mjs", `${dest}/vision_bundle.mjs`);
console.log("MediaPipe WASM copiado a public/mediapipe");
