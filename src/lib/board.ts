import { autoPlace, loosePlace, titlePlace } from "./draw";
import { pickPhoto } from "./match";
import {
  MAX_GOALS,
  type Board,
  type BoardElement,
  type Format,
  type GoalElement,
  type Photo,
  type Place,
  type TextElement,
} from "./types";

export const STORAGE_KEY = "mi-cuadro-de-suenos-2027";
export const TITLE_ID = "title";

export const newId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
export const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

export function emptyBoard(): Board {
  const title: TextElement = {
    kind: "text",
    id: TITLE_ID,
    text: "Mi cuadro de sueños 2027",
    font: "fraunces",
    color: "tinta",
    size: 92,
    z: 1000,
    seed: 7,
    place: {},
  };
  return { version: 1, format: "vertical", elements: [title] };
}

export function loadBoard(): Board | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const b = JSON.parse(raw) as Board;
    return b?.version === 1 && Array.isArray(b.elements) ? b : null;
  } catch {
    return null;
  }
}

/** Devuelve false si el navegador no deja guardar (modo privado o almacenamiento lleno). */
export function saveBoard(board: Board): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(board));
    return true;
  } catch {
    return false;
  }
}

export const goalsOf = (b: Board) => b.elements.filter((e): e is GoalElement => e.kind === "goal");
export const maxZ = (b: Board) => b.elements.reduce((m, e) => Math.max(m, e.z), 0);

export function usedPhotoIds(b: Board, exceptId?: string): Set<string> {
  const s = new Set<string>();
  for (const e of b.elements) if (e.id !== exceptId && e.kind !== "text" && e.photoId) s.add(e.photoId);
  return s;
}

/** Posición guardada o, si no existe para ese formato, la automática. */
export function resolvePlace(b: Board, el: BoardElement, format: Format): Place {
  const saved = el.place[format];
  if (saved) return saved;
  if (el.kind === "goal") {
    const goals = goalsOf(b);
    return autoPlace(format, goals.indexOf(el), goals.length, el.seed, b.lockSpace);
  }
  if (el.kind === "text") return el.id === TITLE_ID ? titlePlace(format, b.lockSpace) : { ...loosePlace(format, el.seed), w: 0, aspect: 0 };
  return loosePlace(format, el.seed);
}

/** Fija las posiciones que falten, para que añadir o quitar metas no mueva las que ya están. */
export function fillPlaces(b: Board, format: Format): Board {
  if (b.elements.every((e) => e.place[format])) return b;
  return {
    ...b,
    elements: b.elements.map((e) => (e.place[format] ? e : { ...e, place: { ...e.place, [format]: resolvePlace(b, e, format) } })),
  };
}

/**
 * Separa los sueños por línea, coma o punto y coma («viajar, leer; correr»).
 * No corta las comas entre números («ahorrar 1,5 millones»).
 */
export function parseLines(text: string): string[] {
  return text
    .split(/\r?\n|;|,(?!\d)|(?<!\d),/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

/** Crea las metas a partir de las líneas y elige una foto distinta para cada una. */
export function createGoals(b: Board, lines: string[], photos: Photo[]): Board {
  const base: Board = { ...b, elements: b.elements.filter((e) => e.kind !== "goal") };
  const used = usedPhotoIds(base);
  const goals: GoalElement[] = lines.slice(0, MAX_GOALS).map((text, i) => {
    const photo = pickPhoto(text, photos, used);
    if (photo) used.add(photo.id);
    return {
      kind: "goal",
      id: newId("meta"),
      text,
      photoId: photo?.id ?? null,
      photoAuto: true,
      font: "anton",
      color: (["papel", "tinta", "mostaza", "papel", "tomate", "tinta", "papel", "pino", "cielo"] as const)[i % 9],
      z: i + 1,
      seed: randomSeed(),
      place: {},
    };
  });
  const withGoals: Board = { ...base, elements: [...goals, ...base.elements] };
  // posiciones nuevas en ambos formatos con la cuenta final de metas
  const reset: Board = { ...withGoals, elements: withGoals.elements.map((e) => (e.kind === "goal" ? { ...e, place: {} } : e)) };
  return fillPlaces(fillPlaces(reset, "vertical"), "horizontal");
}

export function updateElement(b: Board, id: string, fn: (e: BoardElement) => BoardElement): Board {
  return { ...b, elements: b.elements.map((e) => (e.id === id ? fn(e) : e)) };
}

/** Sube o baja una meta en la lista: intercambia su orden y su lugar en el cuadro. */
export function moveGoal(b: Board, id: string, dir: -1 | 1): Board {
  const goals = goalsOf(b);
  const i = goals.findIndex((g) => g.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= goals.length) return b;
  const filled = fillPlaces(fillPlaces(b, "vertical"), "horizontal");
  const fg = goalsOf(filled);
  const a = fg[i], c = fg[j];
  // c pasa al lugar de a en la lista y en el cuadro, y viceversa
  const order = filled.elements.map((e) =>
    e.id === a.id ? { ...c, place: a.place } : e.id === c.id ? { ...a, place: c.place } : e,
  );
  return { ...filled, elements: order };
}

/**
 * Activa o quita el espacio para la hora y reacomoda en formato celular el título y las tarjetas
 * de propósitos (las fotos y textos agregados a mano se quedan donde están).
 */
export function setLockSpace(b: Board, on: boolean): Board {
  const base: Board = {
    ...b,
    lockSpace: on,
    elements: b.elements.map((e) => {
      if (e.kind === "goal" || e.id === TITLE_ID) {
        return { ...e, place: { ...e.place, vertical: undefined } };
      }
      return e;
    }),
  };
  return fillPlaces(base, "vertical");
}
