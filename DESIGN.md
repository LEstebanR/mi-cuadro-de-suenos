# DESIGN.md — Mi cuadro de sueños

## Descubrimiento

- **Artefacto:** herramienta creativa de una sola pantalla (editor de collage) con exportación a PNG.
- **Para quién:** personas comunes, en español, que arman su cuadro de propósitos en celular o computador.
- **Acción principal:** descargar o compartir el cuadro.
- **Adjetivos:** cálido, artesanal, claro, sobrio, sin pretensiones.
- **Esencia:** mesa, papel, tinta.

## Dirección

La interfaz es una **mesa de trabajo neutra**: gris cálido muy claro y liso. El collage (recortes de revista sobre papel) es lo único con color e intensidad; la interfaz no compite con él.

**Gesto propio:** el logotipo «27» recortado en papel. Es el único elemento decorativo de la interfaz.

## Tipografía

- Display: **Fraunces** (redonda, sin cursiva), solo para el logotipo y los títulos de sección.
- Texto e interfaz: **Archivo**.
- Escala: base 15 px, razón ≈1.25 (12 · 14 · 18 · 23 · 29). Mínimo 12 px en textos de apoyo.

## Color (OKLCH)

| Rol | Valor | Uso |
| --- | --- | --- |
| bg (`crema`) | `oklch(0.955 0.004 80)` | mesa |
| surface (`papel`) | `oklch(0.99 0.002 80)` | paneles y controles |
| fg (`tinta`) | `oklch(0.25 0.014 60)` | texto y control activo |
| muted (`tinta-suave`) | `oklch(0.47 0.014 60)` | texto secundario |
| border (`linea`) | `oklch(0.885 0.006 80)` | bordes finos |
| accent (`tomate`) | `#b8361f` | acción principal y selección en el lienzo |

Regla: ~90 % neutros, el tomate solo en la acción principal. El amarillo de Buy Me a Coffee es la única excepción (marca de terceros).

## Forma

- Radios: **8 px** en controles (botones, campos, segmentados), **12 px** en paneles y diálogos. Píldoras solo para etiquetas.
- Elementos en la página: borde fino `linea`, sin sombra.
- Elementos flotantes (menús, diálogos, hoja inferior, barra de edición): sombra suave, sin borde.
- Nunca borde fino y sombra difusa en el mismo elemento. Sin desenfoque decorativo (solo la simulación de la pantalla de bloqueo lo usa, porque imita a iOS).

## Capa de oficio

- **Disposición:** escritorio con columna izquierda (propósitos o, con una pieza elegida, sus opciones) y el lienzo como protagonista; celular con barra fija, lienzo de borde a borde y hoja inferior.
- **Componentes:** estados de reposo, hover, foco visible, deshabilitado y seleccionado en botones, menús y filas.
- **Movimiento:** 150–220 ms, ease-out, solo `transform`/`opacity`; menús desde su esquina; respeta `prefers-reduced-motion`.
- **Íconos:** un solo juego de línea, trazo 2, 24 px de rejilla.
- **Imágenes:** fotos reales de Wikimedia Commons recortadas como de revista; nada de ilustraciones genéricas.
- **Modo oscuro:** fuera de alcance.
- **Accesibilidad:** foco visible (contorno mostaza), objetivos de ≥ 36–44 px, etiquetas y `aria-label` en botones de ícono.

## Auditoría anti-slop

- Fondo: ya no es crema por reflejo; es la mesa neutra elegida. ✔
- Sin puntos ni rejillas decorativas de fondo. ✔
- Sin radios de 24 px; máximo 12 px. ✔
- Sin borde + sombra apilados; sin cristal decorativo. ✔
- Sin sombras de color brillante en botones. ✔
- Sin titulares en cursiva; display solo en títulos cortos. ✔
- Un acento, no una paleta repartida. ✔
- Movimiento corto y con propósito. ✔

## Registro

- 2026-12-01: rediseño «mesa neutra»; tokens OKLCH, dos radios, una regla de sombra.
