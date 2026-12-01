import { expect, test } from "bun:test";
import { BUILTIN_PHOTOS } from "../src/lib/catalog";
import { pickPhoto, rankPhotos, nextAlternative } from "../src/lib/match";

const cat = (t: string) => pickPhoto(t, BUILTIN_PHOTOS, new Set())!;

test("frases específicas ganan a palabras sueltas", () => {
  expect(cat("Correr una maratón en Buenos Aires").id).toBe("maraton");
  expect(cat("Ahorrar para el fondo de emergencia").categories).toContain("finanzas");
});

test("mayúsculas y tildes", () => {
  expect(cat("APRENDER INGLÉS").id).toBe("biblioteca");
  expect(cat("Viajar a Japón").categories).toContain("viajes");
  expect(cat("Ir a la montaña con mi familia").id).toMatch(/montana|familia/);
});

test("casos variados", () => {
  expect(cat("Leer 20 libros").id).toBe("libros");
  expect(cat("Comprar mi casa propia").id).toBe("casa");
  expect(cat("Adoptar un perro").id).toBe("perro");
  expect(cat("Meditar 10 minutos al día").id).toBe("yoga");
  expect(cat("Lanzar mi emprendimiento de café").categories).toContain("trabajo");
  expect(cat("Salir de deudas").categories).toContain("finanzas");
});

test("sin coincidencia → foto neutra", () => {
  expect(cat("Zxqv blorp").categories).toContain("neutral");
  expect(rankPhotos("Zxqv", BUILTIN_PHOTOS)).toHaveLength(BUILTIN_PHOTOS.length);
});

test("no repite si hay alternativas", () => {
  const used = new Set(["maraton"]);
  expect(pickPhoto("correr una maratón", BUILTIN_PHOTOS, used)!.id).not.toBe("maraton");
  const alt = nextAlternative("correr", BUILTIN_PHOTOS, "correr-parque", new Set(["maraton"]))!;
  expect(alt.id).not.toBe("correr-parque");
  expect(alt.id).not.toBe("maraton");
});

test("cenar con amigos → foto de la cena", () => {
  expect(cat("Cenar con mis amigos cada mes").id).toBe("cena-amigos");
});

test("destinos frecuentes", () => {
  expect(cat("Conocer París con mi pareja").id).toBe("paris");
  expect(cat("Viajar a Japón").id).toBe("japon");
  expect(cat("Ir a Machu Picchu").id).toBe("machu-picchu");
  expect(cat("Vacaciones en Cancún").id).toBe("tulum");
  expect(cat("Correr una maratón en Buenos Aires").id).toBe("maraton");
  expect(cat("Ver la aurora boreal").id).toBe("islandia");
  expect(cat("Comprar un carro").id).toBe("volante");
  expect(cat("Casarnos en 2027").id).toBe("anillos");
});

import { createGoals, emptyBoard, parseLines } from "../src/lib/board";

test("varios sueños separados por coma, punto y coma o línea", () => {
  expect(parseLines("Viajar a Japón, leer 12 libros; correr una maratón")).toEqual(["Viajar a Japón", "leer 12 libros", "correr una maratón"]);
  expect(parseLines("1. Aprender inglés\n2) Adoptar un perro, comprar casa")).toEqual(["Aprender inglés", "Adoptar un perro", "comprar casa"]);
  expect(parseLines("Ahorrar 1,5 millones, viajar")).toEqual(["Ahorrar 1,5 millones", "viajar"]);
  expect(parseLines(" , ,; ")).toEqual([]);
});

test("gimnasio y otros propósitos frecuentes", () => {
  expect(cat("Ir al gimnasio 4 veces por semana").categories).toContain("deporte");
  expect(cat("Inscribirme al gimnasio").id).toBe("sala-gimnasio");
  expect(cat("Levantar pesas").id).toBe("peso-muerto");
  expect(cat("Bajar de peso").id).toMatch(/medidas|cinta-correr|gimnasio/);
  expect(cat("Hacer ejercicio en casa").id).toBe("kettlebell");
  expect(cat("Aprender a programar").id).toBe("codigo");
  expect(cat("Aprender a bailar salsa").id).toBe("baile");
  expect(cat("Dormir mejor").id).toBe("habitacion");
  expect(cat("Comprar una moto").id).toBe("moto");
});

test("varios propósitos de gimnasio reciben fotos distintas", () => {
  const b = createGoals(emptyBoard(), ["Ir al gimnasio", "Levantar pesas", "Hacer cardio", "Entrenar en casa"], BUILTIN_PHOTOS);
  const ids = b.elements.filter((e) => e.kind === "goal").map((e) => (e as { photoId: string }).photoId);
  expect(new Set(ids).size).toBe(ids.length);
});

test("presentación, mudanza y pintar un cuadro", () => {
  expect(cat("Dar una charla en una conferencia").id).toBe("auditorio");
  expect(cat("Mudarme a otra ciudad").id).toBe("mudanza");
  expect(cat("Pintar un cuadro").id).toBe("artista");
});
