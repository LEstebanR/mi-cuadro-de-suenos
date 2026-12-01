"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BoardCanvas from "./BoardCanvas";
import Credits from "./Credits";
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
  updateElement,
  usedPhotoIds,
} from "@/lib/board";
import { BUILTIN_PHOTOS } from "@/lib/catalog";
import { autoPlace, colorOf, drawBoard, ensureFonts, loosePlace, type ImageState } from "@/lib/draw";
import { nextAlternative, pickPhoto } from "@/lib/match";
import {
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

const EXAMPLES = "Correr una maratón en Buenos Aires\nAhorrar para el fondo de emergencia\nAprender inglés\nViajar a la playa con mi familia";

type PickerTarget = { mode: "add" } | { mode: "replace"; id: string } | null;

export default function DreamBoardApp() {
  const [board, setBoard] = useState<Board>(() => loadBoard() ?? emptyBoard());
  const [draft, setDraft] = useState("");
  const [uploads, setUploads] = useState<Photo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renderKey, setRenderKey] = useState(0);
  const [picker, setPicker] = useState<PickerTarget>(null);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState("");

  const format = board.format;
  const goals = goalsOf(board);
  const hasGoals = goals.length > 0;
  const selected = board.elements.find((e) => e.id === selectedId) ?? null;

  /* ---------- catálogo (local + comunidad) ---------- */
  useEffect(() => {
    let alive = true;
    fetch("/api/photos")
      .then((r) => (r.ok ? r.json() : { photos: [] }))
      .then((d) => alive && setUploads(d.photos ?? []))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const photos = useMemo(() => [...BUILTIN_PHOTOS, ...uploads], [uploads]);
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

  /* ---------- guardado del borrador ---------- */
  useEffect(() => {
    const t = setTimeout(() => saveBoard(board), 200);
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
    setBoard((b) => createGoals(b, draftLines, photos));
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
      const alt = nextAlternative(el.kind === "goal" ? el.text : "", photos, el.photoId, usedPhotoIds(b, id));
      return alt ? updateElement(b, id, (e) => ({ ...e, photoId: alt.id, photoAuto: false }) as BoardElement) : b;
    });

  const repickIfAuto = (id: string) =>
    setBoard((b) => {
      const el = b.elements.find((e) => e.id === id);
      if (!el || el.kind !== "goal" || !el.photoAuto) return b;
      const p = pickPhoto(el.text, photos, usedPhotoIds(b, id));
      return p && p.id !== el.photoId ? updateElement(b, id, (e) => ({ ...e, photoId: p.id }) as BoardElement) : b;
    });

  const addGoal = () => {
    const text = newGoal.trim();
    if (!text || goals.length >= MAX_GOALS) return;
    setBoard((b) => {
      const g = goalsOf(b);
      const seed = randomSeed();
      const photo = pickPhoto(text, photos, usedPhotoIds(b));
      const el: GoalElement = {
        kind: "goal",
        id: newId("meta"),
        text,
        photoId: photo?.id ?? null,
        photoAuto: true,
        font: "anton",
        color: COLORS[g.length % COLORS.length].id,
        z: maxZ(b) + 1,
        seed,
        place: {
          vertical: autoPlace("vertical", g.length, g.length + 1, seed),
          horizontal: autoPlace("horizontal", g.length, g.length + 1, seed),
        },
      };
      const lastGoal = b.elements.lastIndexOf(g[g.length - 1]);
      const els = [...b.elements];
      els.splice(lastGoal + 1, 0, el);
      return { ...b, elements: els };
    });
    setNewGoal("");
  };

  const addText = () => {
    const id = newId("texto");
    setBoard((b) => {
      const seed = randomSeed();
      const p = (f: Format) => ({ ...loosePlace(f, seed), w: 0, aspect: 0 });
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

  const onUploaded = (photo: Photo) => {
    setUploads((u) => [...u, photo]);
    // se aplica cuando el mapa de fotos ya la incluye
    setTimeout(() => applyPick(photo), 0);
    flash("¡Foto subida! Ya está en el catálogo para todos.");
  };

  const remove = (id: string) => {
    setBoard((b) => ({ ...b, elements: b.elements.filter((e) => e.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const resize = (id: string, f: number) =>
    setBoard((b) =>
      updateElement(b, id, (e) => {
        if (e.kind === "text") return { ...e, size: Math.min(220, Math.max(24, Math.round(e.size * f))) };
        const p = resolvePlace(b, e, b.format);
        return { ...e, place: { ...e.place, [b.format]: { ...p, w: Math.min(0.95, Math.max(0.1, p.w * f)) } } };
      }),
    );

  const rotate = (id: string, deg: number) =>
    setBoard((b) => updateElement(b, id, (e) => ({ ...e, place: { ...e.place, [b.format]: { ...resolvePlace(b, e, b.format), rot: resolvePlace(b, e, b.format).rot + deg } } })));

  const download = async () => {
    setDownloading(true);
    try {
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
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = format === "vertical" ? "mi-cuadro-de-suenos-2027.png" : "mi-cuadro-de-suenos-2027-horizontal.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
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
  const iconBtn = "inline-flex size-11 items-center justify-center rounded-full border border-linea bg-papel text-base hover:border-tinta-suave disabled:opacity-35";

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1400px] flex-col px-3 pb-8 sm:px-6">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 py-4">
        <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">
          Mi cuadro de sueños <span className="text-tomate">2027</span>
        </h1>
        <button type="button" onClick={() => setCreditsOpen(true)} className="ml-auto text-sm font-semibold text-tinta-suave underline underline-offset-4 hover:text-tinta">
          Créditos de las fotos
        </button>
      </header>

      <main className="grid flex-1 gap-5 lg:grid-cols-[minmax(300px,380px)_1fr] lg:items-start">
        {/* ---- propósitos ---- */}
        <section aria-labelledby="goals-title" className="rounded-2xl border border-linea bg-papel p-4 sm:p-5 lg:sticky lg:top-4">
          <h2 id="goals-title" className="font-display text-xl font-bold">
            {hasGoals ? "Tus propósitos" : "¿Qué quieres lograr en 2027?"}
          </h2>

          {!hasGoals ? (
            <div className="mt-3 flex flex-col gap-3">
              <label htmlFor="draft" className="text-sm text-tinta-suave">
                Escribe de 1 a 9 propósitos, uno por línea. También puedes pegarlos todos juntos.
              </label>
              <textarea
                id="draft"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={9}
                placeholder={EXAMPLES}
                className="w-full resize-y rounded-xl border border-linea bg-white p-3 leading-relaxed placeholder:text-tinta-suave/60"
              />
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
              <ol className="flex flex-col gap-2.5">
                {goals.map((g, i) => (
                  <li key={g.id} className={`rounded-xl border p-2 ${selectedId === g.id ? "border-tomate bg-white" : "border-linea bg-white/60"}`}>
                    <div className="flex items-center gap-2">
                      <span aria-hidden className="w-5 shrink-0 text-center font-display font-bold text-tinta-suave">
                        {i + 1}
                      </span>
                      <input
                        value={g.text}
                        aria-label={`Propósito ${i + 1}`}
                        maxLength={120}
                        onFocus={() => setSelectedId(g.id)}
                        onChange={(e) => patch(g.id, (el) => ({ ...el, text: e.target.value }) as BoardElement)}
                        onBlur={() => repickIfAuto(g.id)}
                        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                        className="min-h-11 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 hover:border-linea focus:border-linea focus:bg-white"
                      />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-7">
                      <button type="button" className={btnSoft} onClick={() => { setSelectedId(g.id); changePhoto(g.id); }}>
                        Cambiar foto
                      </button>
                      <button type="button" aria-label={`Subir propósito ${i + 1}`} className={iconBtn} disabled={i === 0} onClick={() => setBoard((b) => moveGoal(b, g.id, -1))}>
                        ↑
                      </button>
                      <button type="button" aria-label={`Bajar propósito ${i + 1}`} className={iconBtn} disabled={i === goals.length - 1} onClick={() => setBoard((b) => moveGoal(b, g.id, 1))}>
                        ↓
                      </button>
                      <button type="button" aria-label={`Quitar propósito ${i + 1}`} className={`${iconBtn} ml-auto`} onClick={() => remove(g.id)}>
                        ✕
                      </button>
                    </div>
                  </li>
                ))}
              </ol>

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
                    placeholder="Otro propósito…"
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
        <section aria-label="Tu cuadro" className="flex min-w-0 flex-col items-center gap-3">
          <div className="flex w-full flex-wrap items-center gap-2">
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
            <button type="button" className={btnSoft} onClick={addText}>
              + Texto
            </button>
            <button type="button" className={btnSoft} onClick={() => setPicker({ mode: "add" })}>
              + Foto
            </button>
            <button
              type="button"
              onClick={download}
              disabled={downloading}
              className={`${btn} ml-auto min-h-12 bg-tomate px-5 text-papel hover:bg-tomate-oscuro disabled:opacity-60`}
            >
              {downloading ? "Preparando…" : "Descargar PNG"}
            </button>
          </div>

          <ElementBar
            el={selected}
            onChangePhoto={changePhoto}
            onChoosePhoto={(id) => setPicker({ mode: "replace", id })}
            onResize={resize}
            onRotate={rotate}
            onRemove={remove}
            onFont={(id, font) => patch(id, (e) => ({ ...e, font }) as BoardElement)}
            onColor={(id, color) => patch(id, (e) => ({ ...e, color }) as BoardElement)}
            onText={(id, text) => patch(id, (e) => ({ ...e, text }) as BoardElement)}
          />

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
          />

          {message && (
            <p role="status" className="rounded-full bg-tinta px-4 py-2 text-sm text-papel">
              {message}
            </p>
          )}
        </section>
      </main>

      <PhotoPicker
        open={picker !== null}
        title={picker?.mode === "replace" ? "Elegir otra foto" : "Agregar una foto"}
        photos={photos}
        usedIds={usedPhotoIds(board)}
        onPick={applyPick}
        onUploaded={onUploaded}
        onClose={() => setPicker(null)}
      />
      <Credits open={creditsOpen} photos={photos} onClose={() => setCreditsOpen(false)} />
    </div>
  );
}

/* ---------- barra del elemento elegido ---------- */

interface BarProps {
  el: BoardElement | null;
  onChangePhoto: (id: string) => void;
  onChoosePhoto: (id: string) => void;
  onResize: (id: string, f: number) => void;
  onRotate: (id: string, deg: number) => void;
  onRemove: (id: string) => void;
  onFont: (id: string, f: FontId) => void;
  onColor: (id: string, c: ColorId) => void;
  onText: (id: string, t: string) => void;
}

function ElementBar({ el, onChangePhoto, onChoosePhoto, onResize, onRotate, onRemove, onFont, onColor, onText }: BarProps) {
  if (!el) {
    return (
      <p className="w-full rounded-xl border border-dashed border-linea px-4 py-3 text-sm text-tinta-suave">
        Toca una foto o un texto para moverlo, cambiarlo o darle estilo. Lo último que muevas queda encima.
      </p>
    );
  }
  const chip = "inline-flex min-h-11 items-center justify-center rounded-full border border-linea bg-papel px-3 text-sm font-semibold hover:border-tinta-suave";
  const label = el.kind === "goal" ? "Propósito" : el.kind === "photo" ? "Foto" : "Texto";
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl border border-linea bg-papel p-2.5" aria-label={`Opciones: ${label}`} role="group">
      {el.kind === "text" && (
        <textarea
          value={el.text}
          onChange={(e) => onText(el.id, e.target.value)}
          rows={Math.min(3, el.text.split("\n").length)}
          aria-label="Texto"
          maxLength={140}
          className="w-full resize-none rounded-lg border border-linea bg-white px-3 py-2"
        />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-bold tracking-wide text-tinta-suave uppercase">{label}</span>
        {el.kind !== "text" && (
          <>
            <button type="button" className={chip} onClick={() => onChangePhoto(el.id)}>
              Cambiar foto
            </button>
            <button type="button" className={chip} onClick={() => onChoosePhoto(el.id)}>
              Elegir foto…
            </button>
          </>
        )}
        <button type="button" className={chip} aria-label="Más pequeño" onClick={() => onResize(el.id, 1 / 1.12)}>
          A−
        </button>
        <button type="button" className={chip} aria-label="Más grande" onClick={() => onResize(el.id, 1.12)}>
          A+
        </button>
        <button type="button" className={chip} aria-label="Girar a la izquierda" onClick={() => onRotate(el.id, -4)}>
          ↺
        </button>
        <button type="button" className={chip} aria-label="Girar a la derecha" onClick={() => onRotate(el.id, 4)}>
          ↻
        </button>
        <button type="button" className={`${chip} ml-auto text-tomate`} onClick={() => onRemove(el.id)}>
          Quitar
        </button>
      </div>
      {el.kind !== "photo" && (
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="radiogroup" aria-label="Fuente" className="flex flex-wrap gap-1">
            {FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={el.font === f.id}
                aria-label={`Fuente ${f.label}`}
                onClick={() => onFont(el.id, f.id)}
                style={{ fontFamily: f.family, fontWeight: f.weight }}
                className={`min-h-11 min-w-11 rounded-full border px-3 text-lg leading-none ${el.font === f.id ? "border-tinta bg-tinta text-papel" : "border-linea bg-white"}`}
              >
                Aa
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-1 sm:ml-auto">
            {COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={el.color === c.id}
                aria-label={`Color ${c.label}`}
                onClick={() => onColor(el.id, c.id)}
                style={{ background: colorOf(c.id).bg }}
                className={`size-11 rounded-full border-2 ${el.color === c.id ? "border-tomate ring-2 ring-tomate ring-offset-2 ring-offset-papel" : "border-linea"}`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
