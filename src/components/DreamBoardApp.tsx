"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import BoardCanvas from "./BoardCanvas";
import Celebration from "./Celebration";
import { CoffeeFloating } from "./CoffeeLink";
import Credits from "./Credits";
import Footer from "./Footer";
import Logo, { Loader } from "./Logo";
import FrameDialog from "./FrameDialog";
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
import { preloadSegmenter } from "@/lib/segmenter";
import { useHistory } from "@/lib/use-history";
import { autoPlace, colorOf, drawBoard, ensureFonts, fontsOf, loosePlace, type ImageState } from "@/lib/draw";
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
  /** tarjeta de Feliz año: null = cerrada; si no, si fue al compartir o al guardar */
  const [celebrate, setCelebrate] = useState<null | "saved" | "shared">(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  // compartir con el menú nativo en pantallas táctiles que acepten archivos; en escritorio se descarga
  const [canShareFiles] = useState(() => {
    try {
      return typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] });
    } catch {
      return false;
    }
  });
  // en pantallas táctiles «Compartir» es la acción principal; en escritorio, «Descargar»
  // celular (táctil o pantalla angosta): compartir es la acción principal. Se actualiza en vivo
  // si cambia el tamaño o el modo (por ejemplo, la vista de celular del inspector).
  const isPhoneLike = useMediaQuery("(pointer: coarse), (max-width: 1023px)");
  const shareFirst = canShareFiles && isPhoneLike;
  const [tipsSeen, setTipsSeen] = useState(() => {
    try {
      return localStorage.getItem(TIPS_KEY) === "1";
    } catch {
      return true;
    }
  });
  const storageWarnedRef = useRef(false);
  const [cutoutId, setCutoutId] = useState<string | null>(null);
  const [frameId, setFrameId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState("");

  const [goalsOpen, setGoalsOpen] = useState(true);
  /** alto del lienzo en pantalla: en horizontal (escritorio) los paneles de la izquierda lo igualan */
  const [canvasH, setCanvasH] = useState(0);
  /** hoja de opciones en celular: abierta solo para la pieza que la pidió */
  const [sheetFor, setSheetFor] = useState<string | null>(null);

  const format = board.format;
  const goals = goalsOf(board);
  const hasGoals = goals.length > 0;
  const selected = board.elements.find((e) => e.id === selectedId) ?? null;
  const sheetOpen = selected !== null && sheetFor === selected.id;

  // pantalla inicial: un cuadro de ejemplo de fondo para que se entienda qué se va a crear
  const [demo] = useState(() => createGoals(emptyBoard(), ["Viajar a Japón", "Correr una maratón", "Adoptar un perro", "Leer 12 libros"], BUILTIN_PHOTOS));
  const showDemo = !hasGoals && board.elements.length <= 1;
  const shownBoard: Board = showDemo ? { ...demo, format, background: board.background } : board;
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
  const neededIds = shownBoard.elements.flatMap((e) => (e.kind !== "text" && e.photoId ? [e.photoId] : []));
  useEffect(() => {
    neededIds.forEach((id) => void loadImage(id));
  }, [neededIds.join("|"), loadImage]); // eslint-disable-line react-hooks/exhaustive-deps

  const usedFonts = fontsOf(shownBoard).sort().join(",");
  useEffect(() => {
    // solo las fuentes que usa el cuadro; si se elige otra, se carga en ese momento
    ensureFonts(usedFonts.split(",").filter(Boolean) as FontId[]).then(() => setRenderKey((k) => k + 1));
  }, [usedFonts]);

  // al elegir una foto, el recortador se prepara en segundo plano (solo la primera vez)
  const selectedHasPhoto = selected !== null && selected.kind !== "text" && Boolean(selected.photoId);
  useEffect(() => {
    if (selectedHasPhoto) preloadSegmenter();
  }, [selectedHasPhoto]);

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
    await ensureFonts(fontsOf(board));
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
      setCelebrate("shared");
    } catch (e) {
      // cerrar el menú de compartir no es un error
      if (!(e instanceof DOMException && e.name === "AbortError")) flash("No se pudo compartir. Prueba con «Descargar».");
    } finally {
      setDownloading(false);
    }
  };

  /**
   * Descargar. La tarjeta de celebración sale solo cuando el archivo ya quedó guardado:
   * - Chrome/Edge de escritorio: diálogo «Guardar» del navegador; se celebra al terminar de escribir.
   * - Otros: descarga normal; si el navegador abre su ventana de guardar (la página pierde el foco),
   *   se espera a que se cierre; si la descarga es directa, se celebra un momento después.
   */
  const download = async () => {
    type SaveHandle = { createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> };
    const picker = (window as unknown as { showSaveFilePicker?: (o: object) => Promise<SaveHandle> }).showSaveFilePicker;
    setDownloading(true);
    try {
      if (picker) {
        let handle: SaveHandle;
        try {
          // se pide la ubicación primero (el navegador lo exige justo después del clic)
          handle = await picker({ suggestedName: fileName, types: [{ description: "Imagen PNG", accept: { "image/png": [".png"] } }] });
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") return; // canceló: sin tarjeta
          throw e;
        }
        const blob = await renderPng();
        const file = await handle.createWritable();
        await file.write(blob);
        await file.close();
        setCelebrate("saved");
        return;
      }

      const blob = await renderPng();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      await waitForSaveDialog();
      setCelebrate("saved");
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
  const btn = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold transition-colors";
  const btnGhost = `${btn} border border-linea bg-papel text-tinta hover:bg-white`;
  const btnPrimary = `${btn} bg-tomate px-5 text-papel hover:bg-tomate-oscuro disabled:opacity-60`;
  const iconTool =
    "grid size-10 place-items-center rounded-lg text-tinta-suave transition-colors hover:bg-papel hover:text-tinta disabled:opacity-30 disabled:hover:bg-transparent";
  const currentBg = BACKGROUNDS.find((x) => x.id === (board.background ?? "carton")) ?? BACKGROUNDS[0];

  const formatSwitch = (
    <div role="radiogroup" aria-label="Formato" className="flex rounded-lg border border-linea bg-papel p-0.5">
      {(
        [
          ["vertical", "Celular", <PhoneIcon key="p" />],
          ["horizontal", "Horizontal", <LandscapeIcon key="l" />],
        ] as const
      ).map(([f, label, icon]) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={format === f}
          aria-label={label}
          title={label}
          onClick={() => setFormat(f)}
          className={`flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-colors ${format === f ? "bg-tinta text-papel" : "text-tinta-suave hover:text-tinta"}`}
        >
          {icon}
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );

  const backgroundOptions = (
    <div role="radiogroup" aria-label="Papel de fondo" className="grid grid-cols-4 gap-2 p-1">
      {BACKGROUNDS.map((bg) => {
        const on = currentBg.id === bg.id;
        return (
          <button
            key={bg.id}
            type="button"
            role="radio"
            aria-checked={on}
            data-close
            onClick={() => setBoard((b) => ({ ...b, background: bg.id }))}
            className="flex flex-col items-center gap-1 rounded-md p-1.5 text-xs text-tinta-suave hover:bg-white"
          >
            <span style={{ background: bg.swatch }} className={`size-9 rounded-full ring-1 ring-black/10 ${on ? "outline-2 outline-offset-2 outline-tinta" : ""}`} />
            {bg.label}
          </button>
        );
      })}
    </div>
  );

  const addMenu = (
    <Menu
      label="Agregar"
      className={`${btnGhost} px-3 sm:px-4`}
      trigger={
        <>
          <PlusIcon />
          <span className="hidden sm:inline">Agregar</span>
        </>
      }
    >
      <MenuItem icon={<TypeIcon />} onClick={addText}>
        Texto
      </MenuItem>
      <MenuItem icon={<ImageIcon />} onClick={() => setPicker({ mode: "add" })}>
        Foto
      </MenuItem>
    </Menu>
  );

  const primaryAction = shareFirst ? (
    // solo el ícono: el menú del teléfono ya incluye «Guardar imagen»
    <button
      type="button"
      onClick={share}
      disabled={downloading}
      aria-label="Compartir o guardar"
      title="Compartir o guardar"
      className="grid size-11 place-items-center rounded-lg bg-tomate text-papel hover:bg-tomate-oscuro disabled:opacity-60"
    >
      {downloading ? <Loader label="Preparando la imagen" /> : <ShareIcon />}
    </button>
  ) : (
    <button type="button" onClick={download} disabled={downloading} className={btnPrimary}>
      {downloading ? <Loader label="Preparando la imagen" /> : <DownloadIcon />}
      {downloading ? "Preparando…" : "Descargar"}
    </button>
  );

  return (
    <div className={`mx-auto flex min-h-dvh max-w-[1400px] flex-col px-2 sm:px-6 lg:h-dvh lg:min-h-0 lg:overflow-hidden lg:pb-3 ${selected ? "pb-28" : "pb-8"}`}>
      <header className="flex items-center gap-2.5 py-3">
        <Logo className="size-8" />
        <h1 className="font-display text-lg font-bold tracking-tight sm:text-xl">Mi cuadro de sueños</h1>
      </header>

      {/* ---- barra de herramientas ---- */}
      <div className="sticky top-0 z-30 -mx-2 mb-3 flex items-center gap-2 border-b border-linea bg-crema px-2 py-2 sm:mx-0 sm:px-0 lg:static lg:border-0 lg:bg-transparent lg:py-0">
        {formatSwitch}
        {/* fondo: en escritorio un menú propio; en celular vive en «⋯» */}
        <div className="hidden lg:block">
        <Menu
          label="Papel de fondo"
          className={`${btnGhost} px-3`}
          trigger={
            <>
              <span style={{ background: currentBg.swatch }} className="size-4 rounded-full ring-1 ring-black/15" />
              Fondo
              <ChevronIcon />
            </>
          }
        >
          {backgroundOptions}
        </Menu>
        </div>
        {addMenu}
        <div className="ml-auto flex items-center gap-1">
          <div className="hidden items-center lg:flex" role="group" aria-label="Historial y vista previa">
            <button type="button" className={iconTool} onClick={history.undo} disabled={!history.canUndo} aria-label="Deshacer" title="Deshacer (Ctrl/⌘ Z)">
              <UndoIcon />
            </button>
            <button type="button" className={iconTool} onClick={history.redo} disabled={!history.canRedo} aria-label="Rehacer" title="Rehacer (Ctrl/⌘ ⇧ Z)">
              <UndoIcon flip />
            </button>
            <button type="button" className={iconTool} onClick={() => setPreviewOpen(true)} aria-label="Ver como fondo de pantalla" title="Ver como fondo">
              <EyeIcon />
            </button>
            {canShareFiles && !shareFirst && (
              <button type="button" className={iconTool} onClick={share} disabled={downloading} aria-label="Compartir imagen" title="Compartir imagen">
                <ShareIcon />
              </button>
            )}
          </div>
          <div className="lg:hidden">
          <Menu label="Más opciones" align="end" className={iconTool} trigger={<DotsIcon />}>
            <div className="flex gap-1 px-1 pb-1">
              <button type="button" data-close className={`${iconTool} flex-1`} onClick={history.undo} disabled={!history.canUndo} aria-label="Deshacer">
                <UndoIcon />
              </button>
              <button type="button" data-close className={`${iconTool} flex-1`} onClick={history.redo} disabled={!history.canRedo} aria-label="Rehacer">
                <UndoIcon flip />
              </button>
            </div>
            <MenuItem icon={<EyeIcon />} onClick={() => setPreviewOpen(true)}>
              Ver como fondo
            </MenuItem>
            {shareFirst && (
              <MenuItem icon={<DownloadIcon />} onClick={download}>
                Descargar PNG
              </MenuItem>
            )}
            <p className="px-3 pt-2 pb-1 text-xs font-semibold text-tinta-suave">Papel de fondo</p>
            {backgroundOptions}
          </Menu>
          </div>
          {primaryAction}
        </div>
      </div>

      <main className="flex flex-1 flex-col gap-4 lg:min-h-0 lg:flex-row lg:items-start lg:gap-5">
        {/* ---- propósitos (plegable en escritorio) ---- */}
        {/* escritorio: con una pieza elegida, su panel ocupa la columna de los propósitos (no tapa el cuadro) */}
        {selected && (
          <ElementPanel
            key={`d-${selected.id}`}
            variant="desktop"
            matchHeight={format === "horizontal" && canvasH > 0 ? canvasH : undefined}
            el={selected}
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
            onFrame={setFrameId}
            onTogglePlain={(id) => patch(id, (e) => ({ ...e, plain: !e.plain }) as BoardElement)}
          />
        )}
        {goalsOpen || !hasGoals ? (
          <section
            aria-labelledby="goals-title"
            style={format === "horizontal" && hasGoals && canvasH > 0 ? ({ "--alto-lienzo": `${canvasH}px` } as React.CSSProperties) : undefined}
            className={`order-2 rounded-xl border border-linea bg-papel p-4 sm:p-5 lg:order-none lg:max-h-full lg:w-[300px] lg:shrink-0 lg:overflow-y-auto lg:[height:var(--alto-lienzo,auto)] ${hasGoals ? "" : "order-1"} ${selected ? "lg:hidden" : ""}`}
          >
            <div className="flex items-center gap-2">
              <h2 id="goals-title" className="font-display text-lg font-bold">
                {hasGoals ? "Tus propósitos" : "¿Qué quieres lograr en 2027?"}
              </h2>
              {hasGoals && (
                <button type="button" onClick={() => setGoalsOpen(false)} className={`${iconTool} ml-auto hidden size-8 lg:grid`} aria-label="Ocultar propósitos" title="Ocultar">
                  <ChevronIcon className="rotate-90" />
                </button>
              )}
            </div>

            {!hasGoals ? (
              <div className="mt-3 flex flex-col gap-3">
                <label htmlFor="draft" className="text-sm text-tinta-suave">
                  Escribe de 1 a 9 propósitos, uno por línea o separados por comas.
                </label>
                <textarea
                  id="draft"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={7}
                  placeholder={EXAMPLES}
                  className="w-full resize-y rounded-lg border border-linea bg-white p-3 leading-relaxed placeholder:text-tinta-suave/60"
                />
                <div className="flex flex-wrap gap-1.5" aria-label="Ideas para empezar">
                  {EXAMPLE_GOALS.filter((x) => !draftLines.includes(x)).slice(0, 6).map((x) => (
                    <button
                      key={x}
                      type="button"
                      onClick={() => setDraft((d) => (d.trim() ? `${d.replace(/\s+$/, "")}\n${x}` : x))}
                      className="rounded-full bg-tinta/[0.05] px-3 py-1.5 text-xs text-tinta-suave transition-colors hover:bg-tinta/10 hover:text-tinta"
                    >
                      + {x}
                    </button>
                  ))}
                </div>
                <span className={`text-sm ${draftLines.length > MAX_GOALS ? "font-semibold text-tomate" : "text-tinta-suave"}`} aria-live="polite">
                  {draftLines.length > MAX_GOALS ? `Son ${draftLines.length}: deja máximo ${MAX_GOALS}` : `${draftLines.length} de ${MAX_GOALS}`}
                </span>
                <button
                  type="button"
                  onClick={create}
                  disabled={draftLines.length === 0 || draftLines.length > MAX_GOALS}
                  className={`${btnPrimary} min-h-12 text-base disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  Crear mi cuadro
                </button>
              </div>
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                <ol className="flex flex-col">
                  {goals.map((g, i) => {
                    const thumb = g.photoId ? photoMap.get(g.photoId) : undefined;
                    const mini =
                      "grid size-8 shrink-0 place-items-center rounded-full text-tinta-suave transition hover:bg-crema hover:text-tinta disabled:opacity-25 disabled:hover:bg-transparent";
                    return (
                      <li
                        key={g.id}
                        className={`group/row relative flex items-center gap-2 rounded-lg py-1 pr-1 pl-1 transition-colors ${selectedId === g.id ? "bg-white outline-1 outline-linea" : "hover:bg-white"}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(g.id);
                            changePhoto(g.id);
                          }}
                          aria-label={`Cambiar foto del propósito ${i + 1}`}
                          title="Cambiar foto"
                          className="group relative size-10 shrink-0 overflow-hidden rounded-md bg-kraft"
                        >
                          {thumb && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumb.thumb ?? thumb.src} alt="" className="h-full w-full object-cover" />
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
                          className="min-h-10 min-w-0 flex-1 truncate rounded-lg bg-transparent px-1 text-sm focus:bg-white focus:outline-none"
                        />
                        {/* en escritorio las acciones aparecen al pasar el mouse, sin quitarle ancho al texto */}
                        <div className="flex items-center lg:pointer-events-none lg:absolute lg:inset-y-1 lg:right-1 lg:rounded-md lg:bg-white lg:pl-1 lg:opacity-0 lg:shadow-[-12px_0_12px_-4px_white] lg:transition-opacity lg:group-focus-within/row:pointer-events-auto lg:group-focus-within/row:opacity-100 lg:group-hover/row:pointer-events-auto lg:group-hover/row:opacity-100">
                        <button type="button" aria-label={`Subir propósito ${i + 1}`} title="Subir" className={mini} disabled={i === 0} onClick={() => setBoard((b) => moveGoal(b, g.id, -1))}>
                          <ArrowIcon />
                        </button>
                        <button type="button" aria-label={`Bajar propósito ${i + 1}`} title="Bajar" className={mini} disabled={i === goals.length - 1} onClick={() => setBoard((b) => moveGoal(b, g.id, 1))}>
                          <ArrowIcon down />
                        </button>
                        <button type="button" aria-label={`Quitar propósito ${i + 1}`} title="Quitar" className={mini} onClick={() => remove(g.id)}>
                          <XIcon />
                        </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>

                {goals.length < MAX_GOALS && (
                  <form
                    className="flex items-center gap-1 rounded-lg border border-linea bg-white p-1 pl-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addGoal();
                    }}
                  >
                    <input
                      value={newGoal}
                      onChange={(e) => setNewGoal(e.target.value)}
                      placeholder="Otro propósito…"
                      aria-label="Nuevo propósito (o varios, separados por comas)"
                      maxLength={120}
                      className="min-h-9 min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
                    />
                    <button type="submit" className="grid size-9 place-items-center rounded-md bg-tinta text-papel disabled:opacity-30" disabled={!newGoal.trim()} aria-label="Agregar propósito">
                      <PlusIcon />
                    </button>
                  </form>
                )}

                <div className="pt-1">
                  {confirmReset ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span>¿Empezar de nuevo?</span>
                      <button type="button" className="font-semibold text-tomate" onClick={reset}>
                        Sí, borrar
                      </button>
                      <button type="button" className="text-tinta-suave" onClick={() => setConfirmReset(false)}>
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="text-xs text-tinta-suave/80 underline-offset-4 hover:text-tinta hover:underline" onClick={() => setConfirmReset(true)}>
                      Empezar de nuevo
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        ) : (
          <button
            type="button"
            onClick={() => setGoalsOpen(true)}
            className={`order-2 hidden shrink-0 flex-col items-center gap-2 rounded-xl border border-linea bg-papel px-2.5 py-4 text-tinta-suave hover:text-tinta lg:order-none ${selected ? "" : "lg:flex"}`}
            aria-label={`Mostrar propósitos (${goals.length})`}
            title="Mostrar propósitos"
          >
            <ListIcon />
            <span className="text-xs font-semibold">{goals.length}</span>
          </button>
        )}

        {/* ---- lienzo ---- */}
        <section aria-label="Tu cuadro" className={`relative flex min-w-0 flex-1 justify-center lg:order-none lg:h-full lg:items-start ${hasGoals ? "order-1" : "order-2"}`}>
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
          {showDemo && (
            <span className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full bg-tinta px-3 py-1 text-xs font-semibold text-papel">
              Ejemplo · escribe tus propósitos para crear el tuyo
            </span>
          )}
          <div className={`-mx-2 w-[calc(100%+1rem)] sm:mx-0 sm:w-auto ${showDemo ? "opacity-90" : ""}`}>
            <BoardCanvas
              board={shownBoard}
              format={format}
              photos={photoMap}
              images={images}
              renderKey={renderKey}
              selectedId={showDemo ? null : selectedId}
              readOnly={showDemo}
              onSelect={setSelectedId}
              onGrab={grab}
              onMove={move}
              onScale={scaleFrom}
              onRotateTo={rotateTo}
              onDisplayHeight={setCanvasH}
            />
          </div>
        </section>
      </main>

      {message && (
        <p role="status" className="toast-in fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-tinta px-4 py-2 text-sm text-papel shadow-lg lg:bottom-8">
          {message}
        </p>
      )}

      <Footer onCredits={() => setCreditsOpen(true)} />

      {/* panel de edición en celular: hoja inferior */}
      {selected && sheetOpen && (
        <ElementPanel
          key={`s-${selected.id}`}
          variant="sheet"
          el={selected}
          onDone={() => setSheetFor(null)}
          onChangePhoto={changePhoto}
          onChoosePhoto={(id) => setPicker({ mode: "replace", id })}
          onResize={resize}
          onRotate={rotate}
          onRemove={(id) => {
            setSheetFor(null);
            remove(id);
          }}
          onFont={(id, font) => patch(id, (e) => ({ ...e, font }) as BoardElement)}
          onColor={(id, color) => patch(id, (e) => ({ ...e, color }) as BoardElement)}
          onText={(id, text) => patch(id, (e) => ({ ...e, text }) as BoardElement)}
          onToggleLabel={(id) => patch(id, (e) => (e.kind === "goal" ? { ...e, showLabel: e.showLabel === false } : e))}
          onCutout={setCutoutId}
          onFrame={setFrameId}
          onTogglePlain={(id) => patch(id, (e) => ({ ...e, plain: !e.plain }) as BoardElement)}
        />
      )}
      {selected && !sheetOpen ? (
        <MobileEditBar
          el={selected}
          onChangePhoto={() => changePhoto(selected.id)}
          onCutout={() => setCutoutId(selected.id)}
          onMore={() => setSheetFor(selected.id)}
          onRemove={() => remove(selected.id)}
          onDone={() => setSelectedId(null)}
        />
      ) : null}
      <CoffeeFloating compactOnMobile={selected !== null} />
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
      {(() => {
        const el = board.elements.find((x) => x.id === frameId);
        if (!el || el.kind === "text" || !el.photoId) return null;
        const photo = photoMap.get(el.photoId);
        if (!photo) return null;
        // proporción del área de la foto dentro de la tarjeta (sin el borde de papel)
        const W = CANVAS_SIZES[format].w;
        const pl = resolvePlace(board, el, format);
        const w = pl.w * W, m = Math.max(6, w * 0.035);
        const aspect = Math.max(0.3, (w * pl.aspect - 2 * m) / (w - 2 * m));
        return (
          <FrameDialog
            key={`${el.id}:${el.photoId}`}
            photo={photo}
            aspect={aspect}
            current={el.crop && el.crop.photoId === el.photoId ? el.crop : undefined}
            onChange={(crop) => patch(el.id, (e) => (e.kind === "text" ? e : { ...e, crop }))}
            onClose={() => setFrameId(null)}
          />
        );
      })()}
      {cutoutEl && (
        <CutoutDialog
          key={`${cutoutEl.id}:${cutoutEl.photoId}`}
          photo={cutoutEl.photoId ? (photoMap.get(cutoutEl.photoId) ?? null) : null}
          current={cutoutEl.cutout}
          onApply={(c) => patch(cutoutEl.id, (e) => (e.kind === "text" ? e : { ...e, cutout: c ?? undefined }))}
          onClose={() => setCutoutId(null)}
        />
      )}
      <Celebration open={celebrate !== null} shared={celebrate === "shared"} onClose={() => setCelebrate(null)} />
      <Credits open={creditsOpen} photos={photos} onClose={() => setCreditsOpen(false)} />
    </div>
  );
}

/* ---------- panel del elemento elegido ---------- */
// Escritorio: columna fija junto al lienzo (no empuja nada). Celular: hoja flotante abajo.

interface PanelProps {
  el: BoardElement;
  /** desktop: columna izquierda en escritorio · sheet: hoja inferior en celular */
  variant: "desktop" | "sheet";
  /** alto fijo (px) para igualar el lienzo horizontal */
  matchHeight?: number;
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
  onFrame: (id: string) => void;
  onTogglePlain: (id: string) => void;
}

function ElementPanel({ el, variant, matchHeight, onDone, onChangePhoto, onChoosePhoto, onResize, onRotate, onRemove, onFont, onColor, onText, onToggleLabel, onCutout, onFrame, onTogglePlain }: PanelProps) {
  const shell =
    variant === "desktop" // columna izquierda en escritorio
      ? "panel-in hidden max-h-full w-[300px] shrink-0 overflow-y-auto rounded-xl border border-linea bg-papel p-4 lg:block"
      : "sheet-in fixed inset-x-0 bottom-0 z-40 max-h-[72dvh] overflow-y-auto rounded-t-xl bg-papel p-4 pb-6 shadow-[0_-16px_40px_-20px_rgba(42,33,24,0.45)] lg:hidden";
  const chip = "inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-linea bg-white px-3 text-sm font-semibold hover:bg-crema";
  const label = el.kind === "goal" ? "Propósito" : el.kind === "photo" ? "Foto" : "Texto";
  return (
    <aside aria-label={`Opciones: ${label}`} className={shell} style={variant === "desktop" && matchHeight ? { height: matchHeight } : undefined}>
      {variant === "sheet" && <span aria-hidden className="mx-auto mb-3 block h-1 w-10 rounded-full bg-tinta/15" />}
      <div className="flex items-center gap-2">
        <h3 className="font-display text-lg font-bold">{label}</h3>
        <button type="button" onClick={onDone} className="ml-auto grid size-9 place-items-center rounded-lg text-tinta-suave hover:bg-white hover:text-tinta" aria-label="Cerrar" title="Cerrar">
          <XIcon />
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
        {el.kind === "photo" && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Texto sobre la foto <span className="font-normal text-tinta-suave">(opcional)</span>
            <input
              value={el.text ?? ""}
              onChange={(e) => onText(el.id, e.target.value)}
              placeholder="Ej.: Nuestra casa en la playa"
              maxLength={120}
              className="min-h-11 rounded-lg border border-linea bg-white px-3 font-normal placeholder:text-tinta-suave/60"
            />
          </label>
        )}
        {el.kind === "goal" && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-linea bg-white px-3 text-sm font-semibold">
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
            <div className="flex gap-1.5">
              <button
                type="button"
                className={chip}
                onClick={() => onFrame(el.id)}
                disabled={!el.photoId || (el.cutout !== undefined && el.cutout.photoId === el.photoId)}
                title={el.cutout && el.cutout.photoId === el.photoId ? "Con la silueta recortada no se usa el encuadre" : "Elegir qué parte de la foto se ve"}
              >
                <CropIcon />
                Encuadrar
              </button>
              <button type="button" className={chip} onClick={() => onCutout(el.id)} disabled={!el.photoId}>
                <ScissorsIcon />
                Silueta
              </button>
            </div>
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

        {(el.kind === "text" || (el.kind === "goal" && el.showLabel !== false) || (el.kind === "photo" && (el.text ?? "").trim() !== "")) && (
          <>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-linea bg-white px-3 text-sm font-semibold">
              <input type="checkbox" role="switch" checked={!el.plain} onChange={() => onTogglePlain(el.id)} className="size-5 accent-tomate" />
              Fondo de papel
            </label>
            <div role="radiogroup" aria-label="Fuente" className="grid grid-cols-4 gap-1.5">
              {FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={(el.font ?? "anton") === f.id}
                  aria-label={`Fuente ${f.label}`}
                  title={f.label}
                  onClick={() => onFont(el.id, f.id)}
                  style={{ fontFamily: f.family, fontWeight: f.weight }}
                  className={`min-h-11 rounded-lg text-lg leading-none transition-colors ${(el.font ?? "anton") === f.id ? "bg-tinta text-papel" : "border border-linea bg-white hover:bg-crema"}`}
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
                  aria-checked={(el.color ?? "papel") === c.id}
                  aria-label={`Color ${c.label}`}
                  title={c.label}
                  onClick={() => onColor(el.id, c.id)}
                  style={{ background: colorOf(c.id).bg }}
                  className={`aspect-square min-h-10 rounded-full ring-1 ring-black/10 ${(el.color ?? "papel") === c.id ? "outline-2 outline-offset-2 outline-tinta" : ""}`}
                />
              ))}
            </div>
          </>
        )}

        <button type="button" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-tinta-suave hover:bg-white hover:text-tomate" onClick={() => onRemove(el.id)}>
          <TrashIcon />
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
  const item = "flex min-w-14 flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 text-xs font-medium text-papel/90 active:bg-white/10";
  return (
    <div
      role="toolbar"
      aria-label="Editar elemento"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center justify-around rounded-xl bg-tinta px-1 py-1 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.5)] lg:hidden"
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
      <button type="button" className={`${item} font-semibold text-papel`} onClick={onDone}>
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
      className="toast-in pointer-events-auto absolute top-3 left-1/2 z-20 w-[min(92%,22rem)] -translate-x-1/2 rounded-xl bg-tinta px-4 py-3 text-papel shadow-[0_12px_32px_-12px_rgba(0,0,0,0.5)]"
    >
      <ul className="space-y-1 text-sm">
        {tips.map((t) => (
          <li key={t} className="flex gap-2">
            <span aria-hidden className="text-papel/50">•</span>
            {t}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onDone} className="mt-2 text-sm font-semibold text-papel underline underline-offset-4">
        Entendido
      </button>
    </div>
  );
}

/* ---------- menú desplegable ---------- */

function Menu({
  label,
  trigger,
  className,
  align = "start",
  children,
}: {
  label: string;
  trigger: React.ReactNode;
  className: string;
  align?: "start" | "end";
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)} className={className}>
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          onClick={(e) => (e.target as HTMLElement).closest("[data-close]") && setOpen(false)}
          className={`menu-in absolute top-full z-40 mt-2 min-w-52 rounded-xl bg-papel p-1.5 shadow-[0_16px_40px_-12px_rgba(42,33,24,0.35)] ${align === "end" ? "right-0 origin-top-right" : "left-0 origin-top-left"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function MenuItem({ icon, onClick, children }: { icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="menuitem" data-close onClick={onClick} className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium text-tinta hover:bg-crema">
      <span className="text-tinta-suave">{icon}</span>
      {children}
    </button>
  );
}

function PlusIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg {...iconProps}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function ArrowIcon({ down = false }: { down?: boolean }) {
  return (
    <svg {...iconProps} style={down ? { transform: "rotate(180deg)" } : undefined}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}

function ChevronIcon({ className = "" }: { className?: string }) {
  return (
    <svg {...iconProps} width={16} height={16} className={className}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </svg>
  );
}

function TypeIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 7V5h16v2M9 19h6M12 5v14" />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-5-5L5 21" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg {...iconProps}>
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg {...iconProps} width={16} height={16}>
      <rect x="7" y="2" width="10" height="20" rx="2" />
    </svg>
  );
}

function LandscapeIcon() {
  return (
    <svg {...iconProps} width={16} height={16}>
      <rect x="2" y="7" width="20" height="10" rx="2" />
    </svg>
  );
}

function CropIcon() {
  return (
    <svg {...iconProps}>
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M18 22V8a2 2 0 0 0-2-2H2" />
    </svg>
  );
}

/**
 * Si el navegador abre su ventana de «Guardar», la página pierde el foco: se espera a que vuelva.
 * Si no se abre nada (descarga directa), se resuelve tras una pausa corta.
 */
function waitForSaveDialog(): Promise<void> {
  return new Promise((resolve) => {
    let dialogOpened = false;
    const onBlur = () => {
      dialogOpened = true;
    };
    const onFocus = () => {
      if (!dialogOpened) return;
      cleanup();
      setTimeout(resolve, 300);
    };
    const cleanup = () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    setTimeout(() => {
      if (!dialogOpened) {
        cleanup();
        resolve();
      }
    }, 1200);
  });
}

/** Coincidencia de una media query que se actualiza en vivo. */
function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
