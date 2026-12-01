import type { Photo } from "./types";

/** Minúsculas, sin tildes ni signos: «Maratón» → «maraton», «Montaña» → «montana». */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokenize(text: string): string[] {
  const n = normalize(text);
  return n ? n.split(" ") : [];
}

/** Palabra igual o con una terminación corta (plural, conjugación cercana): viaje → viajes. */
function tokenMatches(token: string, tagToken: string): boolean {
  if (token === tagToken) return true;
  return tagToken.length >= 4 && token.startsWith(tagToken) && token.length - tagToken.length <= 2;
}

function phraseIn(tokens: string[], phrase: string[]): boolean {
  if (phrase.length === 0) return false;
  outer: for (let i = 0; i + phrase.length <= tokens.length; i++) {
    for (let j = 0; j < phrase.length; j++) {
      if (!tokenMatches(tokens[i + j], phrase[j])) continue outer;
    }
    return true;
  }
  return false;
}

/** Palabras sueltas valen 2; cada palabra extra de una frase suma 3, así lo específico gana. */
function specificity(phrase: string[]): number {
  return 2 + 3 * (phrase.length - 1);
}

/** Palabras generales de cada categoría. Valen 1 punto para todas las fotos de esa categoría. */
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  deporte: ["deporte", "deportes", "ejercicio", "entrenar", "entrenamiento", "competir", "medalla", "atleta", "fisico"],
  viajes: ["viaje", "viajes", "viajar", "conocer", "vacaciones", "turismo", "recorrer", "visitar"],
  finanzas: ["dinero", "plata", "ahorro", "ahorrar", "finanzas", "pagar", "invertir", "deuda", "economia", "pesos", "dolares", "euros"],
  trabajo: ["trabajo", "trabajar", "proyecto", "negocio", "empresa", "profesional", "carrera profesional", "emprender", "cliente"],
  aprendizaje: ["aprender", "estudiar", "curso", "leer", "idioma", "clases", "habilidad", "practicar"],
  bienestar: ["salud", "bienestar", "cuidarme", "dormir", "meditar", "habitos", "feliz", "felicidad", "tranquilidad"],
  relaciones: ["familia", "amigos", "pareja", "amor", "compartir", "tiempo con", "personas", "querer"],
  hogar: ["casa", "hogar", "apartamento", "mudarme", "decorar", "jardin", "cocina"],
};

const STOPWORDS = new Set(
  "a al algo ante como con contra de del desde donde durante el ella en entre era es esa ese esta este esto hacia hasta la las le lo los mas me mi mis muy nos o otra otro para pero por que se sea ser si sin sobre su sus tan te tener tu un una uno unos y ya yo 2026 2027 año ano lograr quiero meta".split(
    " ",
  ),
);

/** Etiquetas derivadas de una descripción libre (para fotos subidas por usuarios). */
export function tagsFromDescription(description: string): string[] {
  return [...new Set(tokenize(description).filter((t) => t.length >= 4 && !STOPWORDS.has(t)))];
}

export function scorePhoto(photo: Photo, tokens: string[]): number {
  let score = 0;
  for (const tag of photo.tags) {
    const phrase = tokenize(tag);
    if (phraseIn(tokens, phrase)) score += specificity(phrase);
  }
  for (const cat of photo.categories) {
    for (const kw of CATEGORY_KEYWORDS[cat] ?? []) {
      if (phraseIn(tokens, tokenize(kw))) score += 1;
    }
  }
  return score;
}

/**
 * Ordena todas las fotos de mejor a peor para un propósito:
 * coincidencias por puntaje → resto de la categoría ganadora → paisajes neutros → todo lo demás.
 */
export function rankPhotos(text: string, photos: Photo[]): Photo[] {
  const tokens = tokenize(text);
  const scored = photos.map((p, i) => ({ p, i, s: tokens.length ? scorePhoto(p, tokens) : 0 }));
  const matched = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
  const topCats = new Set(matched[0]?.p.categories ?? []);
  const seen = new Set(matched.map((x) => x.p.id));
  const rest = scored.filter((x) => !seen.has(x.p.id));
  const bucket = (x: (typeof rest)[number]) =>
    x.p.categories.some((c) => topCats.has(c)) ? 0 : x.p.categories.includes("neutral") ? 1 : 2;
  rest.sort((a, b) => bucket(a) - bucket(b) || a.i - b.i);
  return [...matched, ...rest].map((x) => x.p);
}

/** Primera foto del ranking que no esté usada en el cuadro (si todas lo están, la mejor). */
export function pickPhoto(text: string, photos: Photo[], used: Set<string>): Photo | undefined {
  const ranked = rankPhotos(text, photos);
  return ranked.find((p) => !used.has(p.id)) ?? ranked[0];
}

/** Siguiente alternativa para «Cambiar foto»: recorre el ranking en círculo y salta las usadas. */
export function nextAlternative(
  text: string,
  photos: Photo[],
  currentId: string | null,
  used: Set<string>,
): Photo | undefined {
  const ranked = rankPhotos(text, photos);
  if (ranked.length === 0) return undefined;
  const start = Math.max(0, ranked.findIndex((p) => p.id === currentId));
  for (let k = 1; k <= ranked.length; k++) {
    const p = ranked[(start + k) % ranked.length];
    if (p.id !== currentId && !used.has(p.id)) return p;
  }
  return ranked[(start + 1) % ranked.length];
}
