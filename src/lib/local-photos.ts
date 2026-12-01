// Fotos propias: se guardan solo en este navegador (IndexedDB). Nunca se envían a un servidor.
import type { Photo } from "./types";

const DB_NAME = "mi-cuadro-de-suenos";
const STORE = "fotos";

interface StoredPhoto {
  id: string;
  blob: Blob;
  width: number;
  height: number;
  name: string;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

const urls = new Map<string, string>();

function toPhoto(p: StoredPhoto): Photo {
  let src = urls.get(p.id);
  if (!src) {
    src = URL.createObjectURL(p.blob);
    urls.set(p.id, src);
  }
  return {
    id: p.id,
    src,
    width: p.width,
    height: p.height,
    alt: p.name ? `Tu foto: ${p.name}` : "Tu foto",
    categories: ["mias"],
    tags: [],
    author: "Tú",
    source: null,
    license: "Foto propia (solo en este dispositivo)",
    licenseUrl: null,
    local: true,
  };
}

export async function listLocalPhotos(): Promise<Photo[]> {
  try {
    const all = await tx<StoredPhoto[]>("readonly", (s) => s.getAll() as IDBRequest<StoredPhoto[]>);
    return all.sort((a, b) => a.createdAt - b.createdAt).map(toPhoto);
  } catch {
    return []; // navegación privada o IndexedDB bloqueado
  }
}

export async function addLocalPhoto(blob: Blob, width: number, height: number, name: string): Promise<Photo> {
  const p: StoredPhoto = {
    id: `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    blob,
    width,
    height,
    name: name.replace(/\.[a-z0-9]+$/i, "").slice(0, 60),
    createdAt: Date.now(),
  };
  await tx("readwrite", (s) => s.put(p));
  return toPhoto(p);
}

export async function deleteLocalPhoto(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}
