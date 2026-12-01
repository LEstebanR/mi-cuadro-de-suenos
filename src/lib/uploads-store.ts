// Solo servidor. Guarda las fotos que suben los usuarios y sus datos.
// - Con BLOB_READ_WRITE_TOKEN (Vercel): usa Vercel Blob, porque el disco de Vercel no persiste.
// - Sin él: usa el disco local (UPLOADS_DIR o ./data/uploads).
import { promises as fs } from "node:fs";
import path from "node:path";
import { get, list, put } from "@vercel/blob";
import type { Photo } from "./types";

export interface UploadRecord extends Photo {
  createdAt: string;
  mime: string;
  ext: string;
}

const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const DIR = () => process.env.UPLOADS_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "uploads");
const PREFIX = "uploads/";

export const isValidUploadId = (id: string) => /^u-[a-z0-9]{6,40}$/.test(id);

let cache: { at: number; items: UploadRecord[] } | null = null;
const CACHE_MS = 15_000;

export async function listUploads(): Promise<UploadRecord[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.items;
  const items = blobEnabled() ? await listFromBlob() : await listFromDisk();
  items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  cache = { at: Date.now(), items };
  return items;
}

async function listFromDisk(): Promise<UploadRecord[]> {
  let files: string[];
  try {
    files = await fs.readdir(DIR());
  } catch {
    return [];
  }
  const out: UploadRecord[] = [];
  for (const f of files.filter((f) => f.endsWith(".json"))) {
    try {
      out.push(JSON.parse(await fs.readFile(path.join(/*turbopackIgnore: true*/ DIR(), f), "utf8")));
    } catch {
      /* archivo dañado: se ignora */
    }
  }
  return out;
}

async function listFromBlob(): Promise<UploadRecord[]> {
  const metas: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: PREFIX, cursor });
    metas.push(...page.blobs.filter((b) => b.pathname.endsWith(".json")).map((b) => b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const out = await Promise.all(
    metas.map(async (p) => {
      try {
        const res = await get(p, { access: "public" });
        if (!res) return null;
        return JSON.parse(await new Response(res.stream).text()) as UploadRecord;
      } catch {
        return null;
      }
    }),
  );
  return out.filter((x): x is UploadRecord => x !== null);
}

export async function saveUpload(file: Buffer, record: UploadRecord): Promise<void> {
  const fileName = `${record.id}.${record.ext}`;
  const meta = JSON.stringify(record, null, 2);
  if (blobEnabled()) {
    await put(PREFIX + fileName, file, { access: "public", contentType: record.mime, addRandomSuffix: false });
    await put(`${PREFIX}${record.id}.json`, meta, { access: "public", contentType: "application/json", addRandomSuffix: false });
  } else {
    await fs.mkdir(DIR(), { recursive: true });
    await fs.writeFile(path.join(/*turbopackIgnore: true*/ DIR(), fileName), file);
    // los datos se escriben al final: una foto solo aparece en la lista cuando su archivo ya existe
    await fs.writeFile(path.join(/*turbopackIgnore: true*/ DIR(), `${record.id}.json`), meta);
  }
  cache = null;
}

export async function readUploadFile(id: string): Promise<{ body: BodyInit; mime: string } | null> {
  let record = (await listUploads()).find((r) => r.id === id);
  if (!record) {
    // puede haberse subido en otra instancia después de llenar la caché
    cache = null;
    record = (await listUploads()).find((r) => r.id === id);
  }
  if (!record) return null;
  const fileName = `${record.id}.${record.ext}`;
  if (blobEnabled()) {
    const res = await get(PREFIX + fileName, { access: "public" });
    return res?.stream ? { body: res.stream, mime: record.mime } : null;
  }
  try {
    const buf = await fs.readFile(path.join(/*turbopackIgnore: true*/ DIR(), fileName));
    return { body: new Uint8Array(buf), mime: record.mime };
  } catch {
    return null;
  }
}
