// Copia el runtime WASM de MediaPipe a public/ para servirlo desde la propia app (sin CDN).
import { cpSync, existsSync, mkdirSync } from "node:fs";
const src = "node_modules/@mediapipe/tasks-vision/wasm";
const dest = "public/mediapipe";
if (!existsSync(src)) throw new Error("Falta @mediapipe/tasks-vision: ejecuta bun install");
mkdirSync(dest, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) cpSync(`${src}/${f}`, `${dest}/${f}`);
console.log("MediaPipe WASM copiado a public/mediapipe");
