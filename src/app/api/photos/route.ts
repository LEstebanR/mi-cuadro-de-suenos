import { randomBytes } from "node:crypto";
import { connection, NextResponse } from "next/server";
import sharp, { type Metadata } from "sharp";
import { tagsFromDescription } from "@/lib/match";
import { CATEGORY_IDS, type Photo } from "@/lib/types";
import { listUploads, saveUpload, type UploadRecord } from "@/lib/uploads-store";

/** Vercel limita el cuerpo de una función a ~4,5 MB; el navegador ya comprime antes de enviar. */
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 1600;

const toPublic = (r: UploadRecord): Photo => ({
  id: r.id,
  src: r.src,
  width: r.width,
  height: r.height,
  alt: r.alt,
  categories: r.categories,
  tags: r.tags,
  author: r.author,
  source: r.source,
  license: r.license,
  licenseUrl: r.licenseUrl,
  uploaded: true,
});

export async function GET() {
  await connection(); // siempre en tiempo de petición: la lista cambia con cada subida
  const photos = (await listUploads()).map(toPublic);
  return NextResponse.json({ photos }, { headers: { "Cache-Control": "no-store" } });
}

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad("No se pudo leer el formulario.");
  }

  const file = form.get("file");
  const description = String(form.get("description") ?? "").trim().replace(/\s+/g, " ");
  const author = String(form.get("author") ?? "").trim().slice(0, 80);
  const categories = form.getAll("categories").map(String).filter((c) => (CATEGORY_IDS as string[]).includes(c));
  const extraTags = String(form.get("tags") ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 2 && t.length <= 40)
    .slice(0, 15);

  if (form.get("consent") !== "si") return bad("Debes confirmar que puedes compartir la imagen.");
  if (!(file instanceof Blob) || file.size === 0) return bad("Falta la imagen.");
  if (file.size > MAX_BYTES) return bad("La imagen pesa demasiado (máx. 4 MB).", 413);
  if (description.length < 3 || description.length > 140) return bad("La descripción debe tener entre 3 y 140 caracteres.");
  if (categories.length === 0) return bad("Elige al menos una categoría.");

  let input = Buffer.from(await file.arrayBuffer());
  let meta: Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    return bad("El archivo no es una imagen válida.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) return bad("Formato no admitido. Usa JPG, PNG o WebP.");
  if (!meta.width || !meta.height || meta.width < 300 || meta.height < 300) return bad("La imagen es muy pequeña (mín. 300 px por lado).");

  // El navegador ya la envía comprimida (WebP, ≤1600 px). Solo se recomprime si llega sin esa forma
  // o con metadatos EXIF (que pueden incluir la ubicación).
  const alreadyCompact =
    (meta.format === "webp" || meta.format === "jpeg") &&
    Math.max(meta.width, meta.height) <= MAX_SIDE &&
    file.size <= 1.5 * 1024 * 1024 &&
    !meta.exif;
  let format = meta.format as "webp" | "jpeg";
  if (!alreadyCompact) {
    input = await sharp(input)
      .rotate()
      .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    format = "webp";
  }
  const final = await sharp(input).metadata();

  const id = `u-${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
  const record: UploadRecord = {
    id,
    src: `/api/photos/${id}`,
    width: final.width ?? meta.width,
    height: final.height ?? meta.height,
    alt: description,
    categories,
    tags: [...new Set([...extraTags, ...tagsFromDescription(description)])],
    author: author || "Una persona de la comunidad",
    source: null,
    license: "Compartida por la comunidad de Mi cuadro de sueños",
    licenseUrl: null,
    uploaded: true,
    createdAt: new Date().toISOString(),
    mime: format === "webp" ? "image/webp" : "image/jpeg",
    ext: format === "webp" ? "webp" : "jpg",
  };

  try {
    await saveUpload(input, record);
  } catch (e) {
    console.error("No se pudo guardar la subida", e);
    return bad("No se pudo guardar la imagen. Inténtalo de nuevo.", 500);
  }
  return NextResponse.json({ photo: toPublic(record) }, { status: 201 });
}
