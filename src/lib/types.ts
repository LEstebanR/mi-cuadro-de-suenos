export const CATEGORIES = [
  { id: "deporte", label: "Deporte" },
  { id: "viajes", label: "Viajes" },
  { id: "finanzas", label: "Finanzas" },
  { id: "trabajo", label: "Trabajo y proyectos" },
  { id: "aprendizaje", label: "Aprendizaje" },
  { id: "bienestar", label: "Bienestar" },
  { id: "relaciones", label: "Relaciones" },
  { id: "hogar", label: "Hogar" },
  { id: "neutral", label: "Paisajes" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as CategoryId[];

export interface Photo {
  id: string;
  /** Ruta del catálogo (/photos/…) o blob: de una foto propia. Siempre mismo origen. */
  src: string;
  /** miniatura liviana para listas y selector (si falta, se usa src) */
  thumb?: string;
  width: number;
  height: number;
  alt: string;
  categories: string[];
  tags: string[];
  author: string;
  source: string | null;
  license: string;
  licenseUrl: string | null;
  /** foto propia guardada solo en este navegador (IndexedDB), nunca se sube */
  local?: boolean;
}

export type Format = "vertical" | "horizontal";

export const CANVAS_SIZES: Record<Format, { w: number; h: number }> = {
  vertical: { w: 1080, h: 1920 },
  horizontal: { w: 1920, h: 1080 },
};

/** Posición en el lienzo. x, y = centro como fracción del ancho/alto; w = ancho como fracción del ancho. */
export interface Place {
  x: number;
  y: number;
  w: number;
  /** alto / ancho de la tarjeta (no se usa en textos) */
  aspect: number;
  /** grados */
  rot: number;
}

export const FONTS = [
  { id: "fraunces", label: "Revista", family: '"Fraunces Variable"', weight: 800, scale: 1 },
  { id: "anton", label: "Titular", family: '"Anton"', weight: 400, scale: 1 },
  { id: "caveat", label: "A mano", family: '"Caveat Variable"', weight: 700, scale: 1.3 },
  { id: "elite", label: "Máquina", family: '"Special Elite"', weight: 400, scale: 0.95 },
] as const;
export type FontId = (typeof FONTS)[number]["id"];

/** Colores del recorte de papel. El texto usa siempre el color de mayor contraste. */
export const COLORS = [
  { id: "papel", label: "Papel", bg: "#f7f2e7", fg: "#1d1a17" },
  { id: "tinta", label: "Tinta", bg: "#1d1a17", fg: "#f7f2e7" },
  { id: "tomate", label: "Tomate", bg: "#b8361f", fg: "#fff8ef" },
  { id: "mostaza", label: "Mostaza", bg: "#e3a92b", fg: "#1d1a17" },
  { id: "pino", label: "Pino", bg: "#285e48", fg: "#f7f2e7" },
  { id: "cielo", label: "Cielo", bg: "#2b4c8c", fg: "#f7f2e7" },
] as const;
export type ColorId = (typeof COLORS)[number]["id"];

/** Silueta recortada de una foto: máscara de 1 bit comprimida en base64. */
export interface Cutout {
  /** foto a la que pertenece; si la foto cambia, el recorte deja de aplicarse */
  photoId: string;
  w: number;
  h: number;
  bits: string;
  /** caja del sujeto en fracciones de la foto: [x0, y0, x1, y1] */
  bbox: [number, number, number, number];
}

/** Encuadre de la foto dentro de su tarjeta: centro (0..1 de la foto) y acercamiento (1 = cubrir). */
export interface Crop {
  /** foto a la que pertenece; si la foto cambia, el encuadre deja de aplicarse */
  photoId: string;
  x: number;
  y: number;
  zoom: number;
}

interface BaseElement {
  id: string;
  /** El mayor queda encima. */
  z: number;
  seed: number;
  place: Partial<Record<Format, Place>>;
}

export interface GoalElement extends BaseElement {
  kind: "goal";
  text: string;
  photoId: string | null;
  /** true mientras la foto la elige la app; false si la persona la cambió a mano */
  photoAuto: boolean;
  font: FontId;
  color: ColorId;
  /** false = la foto se muestra sin la etiqueta de texto */
  showLabel?: boolean;
  /** true = etiqueta sin fondo de papel, solo letras */
  plain?: boolean;
  cutout?: Cutout;
  crop?: Crop;
}

export interface PhotoElement extends BaseElement {
  kind: "photo";
  photoId: string;
  cutout?: Cutout;
  crop?: Crop;
  /** texto opcional sobre la foto (como la etiqueta de un propósito) */
  text?: string;
  font?: FontId;
  color?: ColorId;
  plain?: boolean;
}

export interface TextElement extends BaseElement {
  kind: "text";
  text: string;
  font: FontId;
  color: ColorId;
  /** tamaño de letra en px del lienzo (el lado corto mide siempre 1080) */
  size: number;
  /** true = sin fondo de papel, solo letras */
  plain?: boolean;
}

export type BoardElement = GoalElement | PhotoElement | TextElement;

export const BACKGROUNDS = [
  { id: "blanco", label: "Blanco", swatch: "#ffffff" },
  { id: "carton", label: "Cartón", swatch: "#d9c5a3" },
  { id: "corcho", label: "Corcho", swatch: "#b98a56" },
  { id: "crema", label: "Papel crema", swatch: "#f3ead8" },
  { id: "cuadros", label: "Cuaderno", swatch: "#f7f5ee" },
  { id: "rosa", label: "Rosa", swatch: "#efcfc8" },
  { id: "pizarra", label: "Pizarra", swatch: "#2f3b37" },
] as const;
export type BackgroundId = (typeof BACKGROUNDS)[number]["id"];

export interface Board {
  version: 1;
  format: Format;
  /** opcional para borradores guardados antes de existir esta opción */
  background?: BackgroundId;
  /** formato celular: dejar libre la zona de la hora y de los accesos (para usarlo de fondo de pantalla) */
  lockSpace?: boolean;
  elements: BoardElement[];
}

export const MAX_GOALS = 9;
