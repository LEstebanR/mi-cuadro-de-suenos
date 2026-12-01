"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BoardCanvas from "./BoardCanvas";
import Celebration from "./Celebration";
import { CoffeeFloating } from "./CoffeeLink";
import Credits from "./Credits";
import Footer from "./Footer";
import WallpaperPreview from "./WallpaperPreview";
import CutoutDialog from "./CutoutDialog";
import PhotoPicker from "./PhotoPicker";
import {
  createGoals,
  emptyBoard,
  fillPlaces,
  goalsOf,
  loadBoard,
  maxZ,
  moveGoal,
  newId,
  parseLines,
  randomSeed,
  resolvePlace,
  saveBoard,
  setLockSpace,
  updateElement,
  usedPhotoIds,
} from "@/lib/board";
import { BUILTIN_PHOTOS } from "@/lib/catalog";
import { deleteLocalPhoto, listLocalPhotos } from "@/lib/local-photos";
import { useHistory } from "@/lib/use-history";
import { autoPlace, colorOf, drawBoard, ensureFonts, loosePlace, type ImageState } from "@/lib/draw";
import { nextAlternative, pickPhoto } from "@/lib/match";
import {
  BACKGROUNDS,
  CANVAS_SIZES,
  COLORS,
  FONTS,
  MAX_GOALS,
  type Board,
  type BoardElement,
  type ColorId,
  type FontId,
  type Format,
  type GoalElement,
  type Photo,
} from "@/lib/types";

const TIPS_KEY = "mi-cuadro-pistas";
const EXAMPLE_GOALS = [
  "Viajar a Japón",
  "Correr una maratón",
  "Ahorrar para el fondo de emergencia",
  "Aprender inglés",
  "Adoptar un perro",
  "Leer 12 libros",
  "Comprar mi casa",
  "Meditar cada mañana",
];
const EXAMPLES = "Correr una maratón en Buenos Aires\nAhorrar para el fondo de emergencia\nAprender inglés\nViajar a la playa con mi familia";

type PickerTarget = { mode: "add" } | { mode: "replace"; id: string } | null;

export default function DreamBoardApp() {
  const [board, setBoard] = useState<Board>(() => loadBoard() ?? emptyBoard());
  const [draft, setDraft] = useState("");
  const [localPhotos, setLocalPhotos] = useState<Photo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renderKey, setRenderKey] = useState(0);
  const [picker, setPicker] = useState<PickerTarget>(null);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  // compartir con el menú nativo en pantallas táctiles que acepten archivos; en escritorio se descarga
  const [canShareFiles] = useState(() => {
    try {
      return (
        window.matchMedia("(pointer: coarse)").matches &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] })
      );
    } catch {
      return false;
    }
  });
  const [tipsSeen, setTipsSeen] = useState(() => {
    try {
      return localStorage.getItem(TIPS_KEY) === "1";
    } catch {
      return true;
    }
  });
  const storageWarnedRef = useRef(false);
  const [cutoutId, setCutoutId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState("");

  const format = board.format;
  /** En escritorio, el formato horizontal pone propósitos y edición en una sola columna a la derecha. */
  const wide = format === "horizontal";
  const goals = goalsOf(board);
  const hasGoals = goals.length > 0;
  const selected = board.elements.find((e) => e.id === selectedId) ?? null;
  const cutoutEl = (() => {
    const e = board.elements.find((x) => x.id === cutoutId);
    return e && e.kind !== "text" ? e : null;
  })();

  /* ---------- catálogo + fotos propias (solo en este navegador) ---------- */
  useEffect(() => {
    let alive = true;
    listLocalPhotos().then((p) => alive && setLocalPhotos(p));
    return () => {
      alive = false;
    };
  }, []);
  const photos = useMemo(() => [...BUILTIN_PHOTOS, ...localPhotos], [localPhotos]);
  const photoMap = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);

  /* ---------- carga de fotos y fuentes ---------- */
  // mapa mutable compartido con el lienzo; renderKey avisa cuando cambia
  const [images] = useState(() => new Map<string, ImageState>());
  const loadingRef = useRef(new Map<string, Promise<void>>());
  const loadImage = useCallback(
    (id: string): Promise<void> => {
      const existing = loadingRef.current.get(id);
      if (existing) return existing;
      const photo = photoMap.get(id);
      if (!photo) return Promise.resolve();
      images.set(id, "loading");
      const p = new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          images.set(id, img);
          setRenderKey((k) => k + 1);
          resolve();
        };
        img.onerror = () => {
          images.set(id, "error");
          setRenderKey((k) => k + 1);
          resolve();
        };
        img.src = photo.src;
      });
      loadingRef.current.set(id, p);
      return p;
    },
    [photoMap, images],
  );
  const neededIds = board.elements.flatMap((e) => (e.kind !== "text" && e.photoId ? [e.photoId] : []));
  useEffect(() => {
    neededIds.forEach((id) => void loadImage(id));
  }, [neededIds.join("|"), loadImage]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    ensureFonts().then(() => setRenderKey((k) => k + 1));
  }, []);

  /* ---------- deshacer / rehacer ---------- */
  const history = useHistory(board, setBoard);
  const historyRef = useRef(history);
  useEffect(() => {
    historyRef.current = history;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const t = e.target as HTMLElement | null;
      // en campos de texto se respeta el deshacer propio del navegador
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        historyRef.current.undo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        historyRef.current.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ---------- guardado del borrador ---------- */
  useEffect(() => {
    const t = setTimeout(() => {
      if (!saveBoard(board) && !storageWarnedRef.current) {
        storageWarnedRef.current = true;
        const msg = "Este navegador no deja guardar tu borrador (¿modo privado?). Descarga tu cuadro antes de salir.";
        setMessage(msg);
        setTimeout(() => setMessage((m) => (m === msg ? null : m)), 7000);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [board]);

  /* ---------- acciones ---------- */
  const flash = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage((m) => (m === msg ? null : m)), 3500);
  };

  const draftLines = parseLines(draft);
  const create = () => {
    if (draftLines.length === 0 || draftLines.length > MAX_GOALS) return;
    setBoard((b) => createGoals(b, draftLines, BUILTIN_PHOTOS));
    setSelectedId(null);
  };

  const patch = (id: string, fn: (e: BoardElement) => BoardElement) => setBoard((b) => updateElement(b, id, fn));

  const grab = (id: string) =>
    setBoard((b) => {
      const top = maxZ(b);
      const el = b.elements.find((e) => e.id === id);
      return !el || (el.z === top && b.elements.filter((e) => e.z === top).length === 1) ? b : updateElement(b, id, (e) => ({ ...e, z: top + 1 }));
    });

  const move = (id: string, x: number, y: number) =>
    setBoard((b) => updateElement(b, id, (e) => ({ ...e, place: { ...e.place, [b.format]: { ...resolvePlace(b, e, b.format), x, y } } })));

  const setFormat = (f: Format) => setBoard((b) => fillPlaces({ ...b, format: f }, f));

  const changePhoto = (id: string) =>
    setBoard((b) => {
      const el = b.elements.find((e) => e.id === id);
      if (!el || el.kind === "text") return b;
      const alt = nextAlternative(el.kind === "goal" ? el.text : "", BUILTIN_PHOTOS, el.photoId, usedPhotoIds(b, id));
      return alt ? updateElement(b, id, (e) => ({ ...e, photoId: alt.id, photoAuto: false }) as BoardElement) : b;
    });

  const repickIfAuto = (id: string) =>
    setBoard((b) => {
      const el = b.elements.find((e) => e.id === id);
      if (!el || el.kind !== "goal" || !el.photoAuto) return b;
      const p = pickPhoto(el.text, BUILTIN_PHOTOS, usedPhotoIds(b, id));
      return p && p.id !== el.photoId ? updateElement(b, id, (e) => ({ ...e, photoId: p.id }) as BoardElement) : b;
    });

  const addGoal = () => {
    const texts = parseLines(newGoal).slice(0, MAX_GOALS - goals.length);
    if (texts.length === 0) return;
    setBoard((b) => {
      let next = b;
      for (const text of texts) {
        const g = goalsOf(next);
        const seed = randomSeed();
        const photo = pickPhoto(text, BUILTIN_PHOTOS, usedPhotoIds(next));
        const el: GoalElement = {
          kind: "goal",
          id: newId("meta"),
          text,
          photoId: photo?.id ?? null,
          photoAuto: true,
          font: "anton",
          color: COLORS[g.length % COLORS.length].id,
          z: maxZ(next) + 1,
          seed,
          place: {
            vertical: autoPlace("vertical", g.length, g.length + 1, seed, next.lockSpace),
            horizontal: autoPlace("horizontal", g.length, g.length + 1, seed),
          },
        };
        const lastGoal = next.elements.lastIndexOf(g[g.length - 1]);
        const els = [...next.elements];
        els.splice(lastGoal + 1, 0, el);
        next = { ...next, elements: els };
      }
      return next;
    });
    setNewGoal("");
  };

  const addText = () => {
    const id = newId("texto");
    setBoard((b) => {
      const seed = randomSeed();
      const rnd = (seed % 1000) / 1000;
      const p = (f: Format) => ({ x: 0.5 + (rnd - 0.5) * 0.06, y: f === "vertical" ? 0.5 : 0.55, w: 0, aspect: 0, rot: (rnd - 0.5) * 6 });
      return {
        ...b,
        elements: [...b.elements, { kind: "text", id, text: "¡Sí se puede!", font: "caveat", color: "mostaza", size: 70, z: maxZ(b) + 1, seed, place: { vertical: p("vertical"), horizontal: p("horizontal") } }],
      };
    });
    setSelectedId(id);
  };

  const applyPick = (photo: Photo) => {
    const target = picker;
    setPicker(null);
    if (!target) return;
    if (target.mode === "replace") {
      patch(target.id, (e) => ({ ...e, photoId: photo.id, photoAuto: false }) as BoardElement);
      return;
    }
    const id = newId("foto");
    setBoard((b) => {
      const seed = randomSeed();
      return {
        ...b,
        elements: [...b.elements, { kind: "photo", id, photoId: photo.id, z: maxZ(b) + 1, seed, place: { vertical: loosePlace("vertical", seed), horizontal: loosePlace("horizontal", seed) } }],
      };
    });
    setSelectedId(id);
  };

  const onLocalAdded = (photo: Photo) => {
    setLocalPhotos((u) => [...u, photo]);
    // se aplica cuando el mapa de fotos ya la incluye
    setTimeout(() => applyPick(photo), 0);
  };

  const onDeleteLocal = async (photo: Photo) => {
    await deleteLocalPhoto(photo.id);
    setLocalPhotos((u) => u.filter((p) => p.id !== photo.id));
    // las piezas que la usaban vuelven a una foto del catálogo
    setBoard((b) => {
      let next = b;
      for (const e of b.elements) {
        if (e.kind === "text" || e.photoId !== photo.id) continue;
        const alt = pickPhoto(e.kind === "goal" ? e.text : "", BUILTIN_PHOTOS, usedPhotoIds(next, e.id));
        next = updateElement(next, e.id, (x) => ({ ...x, photoId: alt?.id ?? null, photoAuto: true }) as BoardElement);
      }
      return next;
    });
  };

  const remove = (id: string) => {
    setBoard((b) => ({ ...b, elements: b.elements.filter((e) => e.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const scaleFrom = (id: string, base: number, factor: number) =>
    setBoard((b) =>
      updateElement(b, id, (e) => {
        if (e.kind === "text") return { ...e, size: Math.min(260, Math.max(24, Math.round(base * factor))) };
        const p = resolvePlace(b, e, b.format);
        return { ...e, place: { ...e.place, [b.format]: { ...p, w: Math.min(0.98, Math.max(0.08, base * factor)) } } };
      }),
    );

  const resize = (id: string, f: number) =>
    setBoard((b) =>
      updateElement(b, id, (e) => {
        if (e.kind === "text") return { ...e, size: Math.min(260, Math.max(24, Math.round(e.size * f))) };
        const p = resolvePlace(b, e, b.format);
        return { ...e, place: { ...e.place, [b.format]: { ...p, w: Math.min(0.98, Math.max(0.08, p.w * f)) } } };
      }),
    );

  const rotateTo = (id: string, deg: number) =>
    setBoard((b) => updateElement(b, id, (e) => ({ ...e, place: { ...e.place, [b.format]: { ...resolvePlace(b, e, b.format), rot: deg } } })));

  const rotate = (id: string, deg: number) =>
    setBoard((b) => updateElement(b, id, (e) => ({ ...e, place: { ...e.place, [b.format]: { ...resolvePlace(b, e, b.format), rot: resolvePlace(b, e, b.format).rot + deg } } })));

  const fileName = format === "vertical" ? "mi-cuadro-de-suenos-2027.png" : "mi-cuadro-de-suenos-2027-horizontal.png";

  /** El PNG final: mismo dibujo que la vista previa, sin selección ni guías. */
  const renderPng = async (): Promise<Blob> => {
    await ensureFonts();
    await Promise.all(neededIds.map(loadImage));
    const { w, h } = CANVAS_SIZES[format];
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    drawBoard(ctx, board, format, { photos: photoMap, images: images, selectedId: null }, (el) => resolvePlace(board, el, format));
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("toBlob");
    return blob;
  };

  const share = async () => {
    setDownloading(true);
    try {
      const file = new File([await renderPng()], fileName, { type: "image/png" });
      await navigator.share({ files: [file], title: "Mi cuadro de sueños 2027" });
      setCelebrate(true);
    } catch (e) {
      // cerrar el menú de compartir no es un error
      if (!(e instanceof DOMException && e.name === "AbortError")) flash("No se pudo compartir. Prueba con «Descargar».");
    } finally {
      setDownloading(false);
    }
  };

  const download = async () => {
    setDownloading(true);
    try {
      const blob = await renderPng();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setCelebrate(true);
    } catch {
      flash("No se pudo crear el PNG. Inténtalo de nuevo.");
    } finally {
      setDownloading(false);
    }
  };

  const reset = () => {
    setDraft(goals.map((g) => g.text).join("\n"));
    setBoard({ ...emptyBoard(), format });
    setSelectedId(null);
    setConfirmReset(false);
  };

  /* ---------- interfaz ---------- */
  const btn = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors";
  const btnSoft = `${btn} border border-linea bg-papel hover:border-tinta-suave`;
  const iconTool =
    "grid size-9 place-items-center rounded-full text-tinta-suave transition-colors hover:bg-papel hover:text-tinta disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <div className={`mx-auto flex min-h-dvh max-w-[1400px] flex-col px-2 sm:px-6 lg:h-dvh lg:min-h-0 lg:overflow-hidden lg:pb-3 ${selected ? "pb-28" : "pb-8"}`}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 py-4 lg:py-3">
        <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">
          Mi cuadro de sueños <span className="text-tomate">2027</span>
        </h1>
      </header>

      <main
        className={`grid flex-1 gap-5 lg:min-h-0 lg:items-start ${
          wide ? "lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_auto_minmax(0,1fr)] lg:gap-x-5 lg:gap-y-3" : "lg:grid-cols-[minmax(270px,340px)_1fr]"
        }`}
      >
        {/* ---- propósitos ---- */}
        <section aria-labelledby="goals-title" className={`rounded-2xl border border-linea bg-papel p-4 sm:p-5 lg:order-none lg:overflow-y-auto ${hasGoals ? "order-2" : ""} ${
            wide ? "lg:col-start-2 lg:row-start-2 lg:max-h-[42dvh]" : "lg:max-h-full"
          }`}>
          <h2 id="goals-title" className="font-display text-xl font-bold">
            {hasGoals ? "Tus propósitos" : "¿Qué quieres lograr en 2027?"}
          </h2>

          {!hasGoals ? (
            <div className="mt-3 flex flex-col gap-3">
              <label htmlFor="draft" className="text-sm text-tinta-suave">
                Escribe de 1 a 9 propósitos, uno por línea o separados por comas.
              </label>
              <textarea
                id="draft"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={9}
                placeholder={EXAMPLES}
                className="w-full resize-y rounded-xl border border-linea bg-white p-3 leading-relaxed placeholder:text-tinta-suave/60"
              />
              <div className="flex flex-wrap gap-1.5" aria-label="Ideas para empezar">
                {EXAMPLE_GOALS.filter((x) => !draftLines.includes(x)).slice(0, 6).map((x) => (
                  <button
                    key={x}
                    type="button"
                    onClick={() => setDraft((d) => (d.trim() ? `${d.replace(/\s+$/, "")}\n${x}` : x))}
                    className="rounded-full border border-linea bg-white px-3 py-1.5 text-xs text-tinta-suave transition-colors hover:border-tinta-suave hover:text-tinta"
                  >
                    + {x}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className={draftLines.length > MAX_GOALS ? "font-semibold text-tomate" : "text-tinta-suave"} aria-live="polite">
                  {draftLines.length > MAX_GOALS ? `Son ${draftLines.length}: deja máximo ${MAX_GOALS}` : `${draftLines.length} de ${MAX_GOALS}`}
                </span>
              </div>
              <button
                type="button"
                onClick={create}
                disabled={draftLines.length === 0 || draftLines.length > MAX_GOALS}
                className={`${btn} min-h-12 bg-tomate text-base text-papel hover:bg-tomate-oscuro disabled:cursor-not-allowed disabled:opacity-45`}
              >
                Crear mi cuadro
              </button>
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              <ol className="flex flex-col gap-1.5">
                {goals.map((g, i) => {
                  const thumb = g.photoId ? photoMap.get(g.photoId) : undefined;
                  const mini = "grid size-8 shrink-0 place-items-center rounded-full text-sm text-tinta-suave hover:bg-crema hover:text-tinta disabled:opacity-30 disabled:hover:bg-transparent";
                  return (
                    <li
                      key={g.id}
                      className={`flex items-center gap-1.5 rounded-xl border py-1 pr-1 pl-1 ${selectedId === g.id ? "border-tomate bg-white" : "border-linea bg-white/60"}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(g.id);
                          changePhoto(g.id);
                        }}
                        aria-label={`Cambiar foto del propósito ${i + 1}`}
                        title="Cambiar foto"
                        className="group relative size-10 shrink-0 overflow-hidden rounded-lg bg-kraft"
                      >
                        {thumb && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumb.src} alt="" className="h-full w-full object-cover" />
                        )}
                        <span className="absolute inset-0 grid place-items-center bg-tinta/55 text-papel opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                          <RefreshIcon />
                        </span>
                      </button>
                      <input
                        value={g.text}
                        aria-label={`Propósito ${i + 1}`}
                        maxLength={120}
                        onFocus={() => setSelectedId(g.id)}
                        onChange={(e) => patch(g.id, (el) => ({ ...el, text: e.target.value }) as BoardElement)}
                        onBlur={() => repickIfAuto(g.id)}
                        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                        className="min-h-10 min-w-0 flex-1 truncate rounded-lg border border-transparent bg-transparent px-1.5 text-sm hover:border-linea focus:border-linea focus:bg-white"
                      />
                      <button type="button" aria-label={`Subir propósito ${i + 1}`} title="Subir" className={mini} disabled={i === 0} onClick={() => setBoard((b) => moveGoal(b, g.id, -1))}>
                        ↑
                      </button>
                      <button type="button" aria-label={`Bajar propósito ${i + 1}`} title="Bajar" className={mini} disabled={i === goals.length - 1} onClick={() => setBoard((b) => moveGoal(b, g.id, 1))}>
                        ↓
                      </button>
                      <button type="button" aria-label={`Quitar propósito ${i + 1}`} title="Quitar" className={mini} onClick={() => remove(g.id)}>
                        ✕
                      </button>
                    </li>
                  );
                })}
              </ol>
              <p className="text-xs text-tinta-suave">Toca la miniatura para cambiar la foto.</p>

              {goals.length < MAX_GOALS && (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addGoal();
                  }}
                >
                  <input
                    value={newGoal}
                    onChange={(e) => setNewGoal(e.target.value)}
                    placeholder="Otro propósito (o varios, con comas)…"
                    aria-label="Nuevo propósito"
                    maxLength={120}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-linea bg-white px-3"
                  />
                  <button type="submit" className={`${btn} bg-tinta text-papel hover:bg-tinta/85`} disabled={!newGoal.trim()}>
                    Agregar
                  </button>
                </form>
              )}

              <div className="border-t border-linea pt-3">
                {confirmReset ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span>¿Borrar el cuadro y empezar de nuevo?</span>
                    <button type="button" className={`${btn} bg-tomate text-papel`} onClick={reset}>
                      Sí, empezar de nuevo
                    </button>
                    <button type="button" className={btnSoft} onClick={() => setConfirmReset(false)}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button type="button" className="text-sm font-semibold text-tinta-suave underline underline-offset-4 hover:text-tinta" onClick={() => setConfirmReset(true)}>
                    Empezar de nuevo
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* ---- lienzo ---- */}
        <section aria-label="Tu cuadro" className={`flex min-w-0 flex-col gap-3 lg:order-none ${hasGoals ? "order-1" : ""} ${wide ? "lg:contents" : ""}`}>
          <div className={`order-1 flex w-full flex-wrap items-center gap-2 lg:order-none ${wide ? "lg:col-span-2 lg:row-start-1" : ""}`}>
            <div role="radiogroup" aria-label="Formato" className="flex rounded-full border border-linea bg-papel p-1">
              {(
                [
                  ["vertical", "Celular"],
                  ["horizontal", "Horizontal"],
                ] as const
              ).map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={format === f}
                  onClick={() => setFormat(f)}
                  className={`min-h-10 rounded-full px-4 text-sm font-semibold ${format === f ? "bg-tinta text-papel" : "text-tinta-suave hover:text-tinta"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div role="radiogroup" aria-label="Papel de fondo" className="flex items-center gap-1 rounded-full border border-linea bg-papel py-1 pr-1.5 pl-3">
              <span className="mr-1 text-xs font-bold tracking-wide text-tinta-suave uppercase" aria-hidden>
                Fondo
              </span>
              {BACKGROUNDS.map((bg) => {
                const on = (board.background ?? "carton") === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={bg.label}
                    title={bg.label}
                    onClick={() => setBoard((b) => ({ ...b, background: bg.id }))}
                    style={{ background: bg.swatch }}
                    className={`size-8 rounded-full border ${on ? "border-tinta ring-2 ring-tomate ring-offset-1 ring-offset-papel" : "border-linea"}`}
                  />
                );
              })}
            </div>
            <button type="button" className={btnSoft} onClick={addText}>
              + Texto
            </button>
            <button type="button" className={btnSoft} onClick={() => setPicker({ mode: "add" })}>
              + Foto
            </button>
            <div className="flex items-center gap-1" role="group" aria-label="Historial y vista previa">
              <button type="button" className={iconTool} onClick={history.undo} disabled={!history.canUndo} aria-label="Deshacer" title="Deshacer (Ctrl/⌘ Z)">
                <UndoIcon />
              </button>
              <button type="button" className={iconTool} onClick={history.redo} disabled={!history.canRedo} aria-label="Rehacer" title="Rehacer (Ctrl/⌘ ⇧ Z)">
                <UndoIcon flip />
              </button>
              <button type="button" className={iconTool} onClick={() => setPreviewOpen(true)} aria-label="Ver como fondo de pantalla" title="Ver como fondo">
                <EyeIcon />
              </button>
            </div>
            {canShareFiles ? (
              <div className="ml-auto flex items-center gap-1">
                <button type="button" className={iconTool} onClick={download} disabled={downloading} aria-label="Descargar PNG" title="Descargar PNG">
                  <DownloadIcon />
                </button>
                <button
                  type="button"
                  onClick={share}
                  disabled={downloading}
                  className={`${btn} min-h-12 bg-tomate px-5 text-papel hover:bg-tomate-oscuro disabled:opacity-60`}
                >
                  <ShareIcon />
                  {downloading ? "Preparando…" : "Compartir"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={download}
                disabled={downloading}
                className={`${btn} ml-auto min-h-12 bg-tomate px-5 text-papel hover:bg-tomate-oscuro disabled:opacity-60`}
              >
                {downloading ? "Preparando…" : "Descargar PNG"}
              </button>
            )}
          </div>

          <div className={wide ? "contents" : "contents lg:flex lg:flex-row lg:items-start lg:justify-center lg:gap-4"}>
            <div className={`order-2 relative flex w-full min-w-0 flex-1 justify-center lg:order-none ${wide ? "lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:items-start" : ""}`}>
            {selected && !tipsSeen && (
              <FirstTips
                onDone={() => {
                  setTipsSeen(true);
                  try {
                    localStorage.setItem(TIPS_KEY, "1");
                  } catch {
                    /* sin almacenamiento: se volverán a mostrar */
                  }
                }}
              />
            )}
            <BoardCanvas
              board={board}
              format={format}
              photos={photoMap}
              images={images}
              renderKey={renderKey}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onGrab={grab}
              onMove={move}
              onScale={scaleFrom}
              onRotateTo={rotateTo}
            />
            </div>

            <ElementPanel
              el={selected}
              wide={wide}
              onDone={() => setSelectedId(null)}
              onChangePhoto={changePhoto}
              onChoosePhoto={(id) => setPicker({ mode: "replace", id })}
              onResize={resize}
              onRotate={rotate}
              onRemove={remove}
              onFont={(id, font) => patch(id, (e) => ({ ...e, font }) as BoardElement)}
              onColor={(id, color) => patch(id, (e) => ({ ...e, color }) as BoardElement)}
              onText={(id, text) => patch(id, (e) => ({ ...e, text }) as BoardElement)}
              onToggleLabel={(id) => patch(id, (e) => (e.kind === "goal" ? { ...e, showLabel: e.showLabel === false } : e))}
              onCutout={setCutoutId}
              onTogglePlain={(id) => patch(id, (e) => (e.kind === "photo" ? e : { ...e, plain: !e.plain }))}
            />
          </div>

          {message && (
            <p role="status" className={`order-4 self-center rounded-full bg-tinta px-4 py-2 text-sm text-papel lg:order-none ${wide ? "lg:fixed lg:bottom-20 lg:left-1/2 lg:-translate-x-1/2" : ""}`}>
              {message}
            </p>
          )}
        </section>
      </main>

      <Footer onCredits={() => setCreditsOpen(true)} />
      {selected ? (
        <MobileEditBar
          el={selected}
          onChangePhoto={() => changePhoto(selected.id)}
          onCutout={() => setCutoutId(selected.id)}
          onMore={() => {
            const panel = document.getElementById("panel-edicion");
            panel?.scrollIntoView({ behavior: "smooth", block: "start" });
            if (selected.kind === "text") setTimeout(() => panel?.querySelector("textarea")?.focus({ preventScroll: true }), 350);
          }}
          onRemove={() => remove(selected.id)}
          onDone={() => setSelectedId(null)}
        />
      ) : null}
      <CoffeeFloating hiddenOnMobile={selected !== null} />
      <WallpaperPreview
        open={previewOpen}
        board={board}
        format={format}
        photos={photoMap}
        images={images}
        onToggleLockSpace={() => setBoard((b) => setLockSpace(b, !b.lockSpace))}
        onClose={() => setPreviewOpen(false)}
      />

      <PhotoPicker
        open={picker !== null}
        title={picker?.mode === "replace" ? "Elegir otra foto" : "Agregar una foto"}
        photos={photos}
        usedIds={usedPhotoIds(board)}
        onPick={applyPick}
        onAdded={onLocalAdded}
        onDeleteLocal={(p) => void onDeleteLocal(p)}
        onClose={() => setPicker(null)}
      />
      {cutoutEl && (
        <CutoutDialog
          key={`${cutoutEl.id}:${cutoutEl.photoId}`}
          photo={cutoutEl.photoId ? (photoMap.get(cutoutEl.photoId) ?? null) : null}
          current={cutoutEl.cutout}
          onApply={(c) => patch(cutoutEl.id, (e) => (e.kind === "text" ? e : { ...e, cutout: c ?? undefined }))}
          onClose={() => setCutoutId(null)}
        />
      )}
      <Celebration open={celebrate} onClose={() => setCelebrate(false)} />
      <Credits open={creditsOpen} photos={photos} onClose={() => setCreditsOpen(false)} />
    </div>
  );
}

/* ---------- panel del elemento elegido ---------- */
// Escritorio: columna fija junto al lienzo (no empuja nada). Celular: hoja flotante abajo.

interface PanelProps {
  el: BoardElement | null;
  wide: boolean;
  onDone: () => void;
  onChangePhoto: (id: string) => void;
  onChoosePhoto: (id: string) => void;
  onResize: (id: string, f: number) => void;
  onRotate: (id: string, deg: number) => void;
  onRemove: (id: string) => void;
  onFont: (id: string, f: FontId) => void;
  onColor: (id: string, c: ColorId) => void;
  onText: (id: string, t: string) => void;
  onToggleLabel: (id: string) => void;
  onCutout: (id: string) => void;
  onTogglePlain: (id: string) => void;
}

function ElementPanel({ el, wide, onDone, onChangePhoto, onChoosePhoto, onResize, onRotate, onRemove, onFont, onColor, onText, onToggleLabel, onCutout, onTogglePlain }: PanelProps) {
  const shell = `order-3 w-full rounded-2xl border border-linea bg-papel p-4 lg:order-none lg:overflow-y-auto ${
    wide ? "lg:col-start-2 lg:row-start-3 lg:max-h-full lg:self-stretch" : "lg:max-h-[calc(100dvh-190px)] lg:w-72 lg:shrink-0"
  }`;
  if (!el) {
    return (
      <aside className={shell} aria-label="Ayuda">
        <h3 className="font-display text-lg font-bold">Edita tu cuadro</h3>
        <ul className="mt-2 space-y-1.5 text-sm text-tinta-suave">
          <li>Toca una foto o un texto para elegirlo.</li>
          <li>Arrástralo para moverlo: lo último que muevas queda encima. En el celular, primero tócalo y luego arrástralo; deslizar sobre el resto del cuadro mueve la página.</li>
          <li>Usa la manija roja de la esquina para ampliarlo o reducirlo.</li>
          <li>Con «+ Texto» y «+ Foto» agregas más recortes.</li>
        </ul>
      </aside>
    );
  }
  const chip = "inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-full border border-linea bg-white px-3 text-sm font-semibold hover:border-tinta-suave";
  const label = el.kind === "goal" ? "Propósito" : el.kind === "photo" ? "Foto" : "Texto";
  return (
    <aside
      id="panel-edicion"
      aria-label={`Opciones: ${label}`}
      className={shell}
    >
      <div className="flex items-center gap-2">
        <h3 className="font-display text-lg font-bold">{label}</h3>
        <button type="button" onClick={onDone} className="ml-auto min-h-10 rounded-full bg-tinta px-4 text-sm font-semibold text-papel">
          Listo
        </button>
      </div>

      <div className="mt-3 flex flex-col gap-3">
        {el.kind === "text" && (
          <textarea
            value={el.text}
            onChange={(e) => onText(el.id, e.target.value)}
            rows={2}
            aria-label="Texto"
            maxLength={140}
            className="w-full resize-none rounded-lg border border-linea bg-white px-3 py-2"
          />
        )}
        {el.kind === "goal" && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-linea bg-white px-3 text-sm font-semibold">
            <input
              type="checkbox"
              role="switch"
              checked={el.showLabel !== false}
              onChange={() => onToggleLabel(el.id)}
              className="size-5 accent-tomate"
            />
            Texto sobre la foto
          </label>
        )}

        {el.kind !== "text" && (
          <>
            <div className="flex gap-1.5">
              <button type="button" className={chip} onClick={() => onChangePhoto(el.id)}>
                Cambiar foto
              </button>
              <button type="button" className={chip} onClick={() => onChoosePhoto(el.id)}>
                Elegir…
              </button>
            </div>
            <button type="button" className={chip} onClick={() => onCutout(el.id)} disabled={!el.photoId}>
              <ScissorsIcon />
              {el.cutout && el.cutout.photoId === el.photoId ? "Ajustar recorte" : "Recortar silueta"}
            </button>
          </>
        )}

        <div className="flex gap-1.5" role="group" aria-label="Tamaño y giro">
          <button type="button" className={chip} title="Reducir" onClick={() => onResize(el.id, 1 / 1.12)}>
            <ShrinkIcon />
            Reducir
          </button>
          <button type="button" className={chip} title="Ampliar" onClick={() => onResize(el.id, 1.12)}>
            <GrowIcon />
            Ampliar
          </button>
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Girar">
          <button type="button" className={chip} aria-label="Girar a la izquierda" title="Girar a la izquierda" onClick={() => onRotate(el.id, -4)}>
            ↺
          </button>
          <button type="button" className={chip} aria-label="Girar a la derecha" title="Girar a la derecha" onClick={() => onRotate(el.id, 4)}>
            ↻
          </button>
        </div>

        {(el.kind === "text" || (el.kind === "goal" && el.showLabel !== false)) && (
          <>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-linea bg-white px-3 text-sm font-semibold">
              <input type="checkbox" role="switch" checked={!el.plain} onChange={() => onTogglePlain(el.id)} className="size-5 accent-tomate" />
              Fondo de papel
            </label>
            <div role="radiogroup" aria-label="Fuente" className="grid grid-cols-4 gap-1.5">
              {FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={el.font === f.id}
                  aria-label={`Fuente ${f.label}`}
                  title={f.label}
                  onClick={() => onFont(el.id, f.id)}
                  style={{ fontFamily: f.family, fontWeight: f.weight }}
                  className={`min-h-11 rounded-xl border text-lg leading-none ${el.font === f.id ? "border-tinta bg-tinta text-papel" : "border-linea bg-white"}`}
                >
                  Aa
                </button>
              ))}
            </div>
            <div role="radiogroup" aria-label="Color" className="grid grid-cols-6 gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={el.color === c.id}
                  aria-label={`Color ${c.label}`}
                  title={c.label}
                  onClick={() => onColor(el.id, c.id)}
                  style={{ background: colorOf(c.id).bg }}
                  className={`aspect-square min-h-10 rounded-full border-2 ${el.color === c.id ? "border-tomate ring-2 ring-tomate ring-offset-2 ring-offset-papel" : "border-linea"}`}
                />
              ))}
            </div>
          </>
        )}

        <button type="button" className="min-h-11 rounded-full text-sm font-semibold text-tomate hover:bg-tomate/10" onClick={() => onRemove(el.id)}>
          Quitar del cuadro
        </button>
      </div>
    </aside>
  );
}

/* ---------- íconos ---------- */

const iconProps = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/** Flechas hacia afuera: ampliar */
function GrowIcon() {
  return (
    <svg {...iconProps}>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}

/** Flechas hacia adentro: reducir */
function ShrinkIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
    </svg>
  );
}

function ScissorsIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg {...iconProps}>
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5" />
    </svg>
  );
}

function UndoIcon({ flip = false }: { flip?: boolean }) {
  return (
    <svg {...iconProps} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg {...iconProps}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/* ---------- barra flotante de edición (solo celular) ---------- */

function MobileEditBar({
  el,
  onChangePhoto,
  onCutout,
  onMore,
  onRemove,
  onDone,
}: {
  el: BoardElement;
  onChangePhoto: () => void;
  onCutout: () => void;
  onMore: () => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const item = "flex min-w-14 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium text-papel/90 active:bg-white/10";
  return (
    <div
      role="toolbar"
      aria-label="Editar elemento"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center justify-around rounded-2xl bg-tinta/95 px-1 py-1 shadow-[0_12px_32px_-10px_rgba(0,0,0,0.55)] backdrop-blur lg:hidden"
    >
      {el.kind === "text" ? (
        <button type="button" className={item} onClick={onMore}>
          <PencilIcon />
          Editar
        </button>
      ) : (
        <>
          <button type="button" className={item} onClick={onChangePhoto}>
            <RefreshIcon />
            Foto
          </button>
          <button type="button" className={item} onClick={onCutout}>
            <ScissorsIcon />
            Recortar
          </button>
        </>
      )}
      <button type="button" className={item} onClick={onMore}>
        <SlidersIcon />
        Estilo
      </button>
      <button type="button" className={item} onClick={onRemove}>
        <TrashIcon />
        Quitar
      </button>
      <button type="button" className={`${item} text-mostaza`} onClick={onDone}>
        <CheckIcon />
        Listo
      </button>
    </div>
  );
}

function PencilIcon() {
  return (
    <svg {...iconProps}>
      <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg {...iconProps}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 3v12M7 8l5-5 5 5" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

/* ---------- pistas de primer uso (una sola vez) ---------- */

function FirstTips({ onDone }: { onDone: () => void }) {
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    const t = setTimeout(onDone, 9000);
    return () => clearTimeout(t);
  }, [onDone]);
  const tips = touch
    ? ["Arrastra la pieza elegida para moverla", "Pellizca con dos dedos para el tamaño y el giro", "Desliza fuera de la pieza para bajar"]
    : ["Arrastra para mover; lo último queda encima", "Usa la manija roja para el tamaño", "Ctrl/⌘ Z deshace cualquier cambio"];
  return (
    <div
      role="status"
      className="pointer-events-auto absolute top-3 left-1/2 z-20 w-[min(92%,22rem)] -translate-x-1/2 rounded-2xl bg-tinta/92 px-4 py-3 text-papel shadow-xl backdrop-blur"
    >
      <ul className="space-y-1 text-sm">
        {tips.map((t) => (
          <li key={t} className="flex gap-2">
            <span aria-hidden className="text-mostaza">•</span>
            {t}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onDone} className="mt-2 text-sm font-semibold text-mostaza underline-offset-4 hover:underline">
        Entendido
      </button>
    </div>
  );
}
