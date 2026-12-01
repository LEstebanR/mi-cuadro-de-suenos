// Genera miniaturas WebP (320 px) de las fotos del catálogo para el selector y las listas.
// Uso: bun scripts/make-thumbs.ts  (solo crea las que faltan)
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import sharp from "sharp";

const SRC = "public/photos", DEST = "public/thumbs";
mkdirSync(DEST, { recursive: true });
let made = 0, bytes = 0;
for (const f of readdirSync(SRC).filter((f) => f.endsWith(".jpg"))) {
  const out = `${DEST}/${f.replace(/\.jpg$/, ".webp")}`;
  if (!existsSync(out)) {
    await sharp(`${SRC}/${f}`).resize(320, 320, { fit: "inside" }).webp({ quality: 72 }).toFile(out);
    made++;
  }
  bytes += statSync(out).size;
}
console.log(`${made} miniaturas nuevas · total ${(bytes / 1048576).toFixed(2)} MB`);
