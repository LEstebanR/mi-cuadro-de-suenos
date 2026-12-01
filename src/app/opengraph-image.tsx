import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// Imagen para compartir el enlace (WhatsApp, Facebook, LinkedIn, X). Se genera al compilar.
export const alt = "Mi cuadro de sueños 2027: escribe tus propósitos y arma un collage de recortes para el fondo de tu celular.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (pkg: string, file: string) => readFile(join(process.cwd(), "node_modules", pkg, "files", file));
const photo = async (id: string) => `data:image/jpeg;base64,${(await readFile(join(process.cwd(), "public/photos", `${id}.jpg`))).toString("base64")}`;

// colores del sistema (DESIGN.md)
const MESA = "#f0efec";
const TINTA = "#2a2118";
const TINTA_SUAVE = "#6b6259";
const PAPEL = "#f8f4ea";
const KRAFT = "#d9c5a3";

// lecturas al cargar el módulo: la imagen se genera una vez al compilar (no en cada visita)
const [fraunces, archivo, anton, japon, maraton, perro, libros] = await Promise.all([
  font("@fontsource/fraunces", "fraunces-latin-800-normal.woff"),
  font("@fontsource/archivo", "archivo-latin-500-normal.woff"),
  font("@fontsource/anton", "anton-latin-400-normal.woff"),
  photo("japon"),
  photo("maraton"),
  photo("perro"),
  photo("libros"),
]);

export default async function Image() {

  const cards = [
    { src: japon, label: "Viajar a Japón", x: 40, y: 40, w: 230, h: 190, rot: -4, bg: PAPEL, fg: TINTA },
    { src: maraton, label: "Correr una maratón", x: 290, y: 60, w: 210, h: 250, rot: 3, bg: TINTA, fg: PAPEL },
    { src: perro, label: "Adoptar un perro", x: 30, y: 260, w: 240, h: 230, rot: 2, bg: "#e3a92b", fg: TINTA },
    { src: libros, label: "Leer 12 libros", x: 285, y: 330, w: 220, h: 170, rot: -3, bg: PAPEL, fg: TINTA },
  ];

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: MESA, padding: 56, gap: 48 }}>
        {/* texto */}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 520 }}>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              background: TINTA,
              color: PAPEL,
              fontFamily: "Fraunces",
              fontSize: 34,
              padding: "6px 14px",
              transform: "rotate(-6deg)",
            }}
          >
            27
          </div>
          <div style={{ display: "flex", marginTop: 34, fontFamily: "Fraunces", fontSize: 76, lineHeight: 1.02, color: TINTA, letterSpacing: -1.5 }}>
            Mi cuadro de sueños 2027
          </div>
          <div style={{ display: "flex", marginTop: 24, fontFamily: "Archivo", fontSize: 28, lineHeight: 1.35, color: TINTA_SUAVE }}>
            Escribe tus propósitos y arma un collage de recortes para el fondo de tu celular.
          </div>
        </div>

        {/* collage sobre papel kraft */}
        <div style={{ display: "flex", position: "relative", flex: 1, background: KRAFT, borderRadius: 4, boxShadow: "0 14px 30px -14px rgba(42,33,24,0.5)" }}>
          {cards.map((c) => (
            <div
              key={c.label}
              style={{
                position: "absolute",
                left: c.x,
                top: c.y,
                width: c.w,
                height: c.h,
                display: "flex",
                flexDirection: "column",
                background: PAPEL,
                padding: 8,
                transform: `rotate(${c.rot}deg)`,
                boxShadow: "0 8px 18px -8px rgba(42,33,24,0.55)",
              }}
            >
              <img src={c.src} alt="" width={c.w - 16} height={c.h - 16} style={{ objectFit: "cover" }} />
              <div
                style={{
                  position: "absolute",
                  bottom: 16,
                  left: 18,
                  display: "flex",
                  background: c.bg,
                  color: c.fg,
                  fontFamily: "Anton",
                  fontSize: 20,
                  padding: "3px 10px",
                }}
              >
                {c.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Fraunces", data: fraunces, weight: 800, style: "normal" },
        { name: "Archivo", data: archivo, weight: 500, style: "normal" },
        { name: "Anton", data: anton, weight: 400, style: "normal" },
      ],
    },
  );
}
