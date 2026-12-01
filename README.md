# Mi cuadro de sueños 2027

Escribe de 1 a 9 propósitos y la app arma un collage con recortes de revista: elige una foto para cada meta y te deja mover, ampliar o reducir (con la manija de la esquina) fotos y textos —lo último que mueves queda encima—, mostrar u ocultar el texto sobre cada foto, cambiar fuentes, colores y papel de fondo (cartón, corcho, crema, cuaderno, rosa o pizarra), y descargar un PNG en dos formatos:

- **Celular**: 1080 × 1920 px → `mi-cuadro-de-suenos-2027.png`
- **Horizontal**: 1920 × 1080 px → `mi-cuadro-de-suenos-2027-horizontal.png`

El borrador (metas, orden, fotos y posiciones) se guarda en `localStorage`.

## Comandos

Requiere [Bun](https://bun.sh).

```bash
bun install      # instalar
bun run dev      # desarrollo en http://localhost:3000
bun run build    # compilación de producción
bun run start    # servir la compilación
bun test         # pruebas del selector de fotos
```

## Fotos

- **Catálogo incluido** (`public/photos`, datos en `src/lib/catalog.ts`): 90 fotos de Wikimedia Commons —entre ellas 17 destinos de viaje frecuentes (París, Nueva York, Roma, Machu Picchu, Cancún/Tulum, Cartagena, Buenos Aires, Japón…)— más 3 paisajes neutros. Todas con licencia que permite uso y redistribución (dominio público, CC0, CC BY o CC BY-SA). Autor, fuente y licencia de cada una están en «Créditos de las fotos» (pie de página). Las licencias se tomaron de los metadatos de Commons; no se revisó cada archivo a mano.
- **Fotos propias**: con «+ Foto → Usar una foto mía» cualquiera puede usar una imagen de su dispositivo. Se comprime en el navegador (lado mayor ≤ 1600 px) y se guarda solo en ese navegador (IndexedDB). No se sube a ningún servidor ni la ven otras personas.

## Recorte de silueta

«Recortar silueta» separa el sujeto principal del fondo con un toque, usando MediaPipe MagicTouch (`@mediapipe/tasks-vision`, Apache-2.0). Corre en el navegador, en un Web Worker (`public/segment-worker.mjs`) para no congelar la interfaz, con respaldo en el hilo principal. El modelo (`public/models/magic_touch.tflite`, 6 MB) y el runtime WASM (copiado a `public/mediapipe` por `bun run dev`/`build`) se sirven desde la propia app, se precargan al elegir una foto y quedan en caché 30 días.

Las miniaturas del catálogo (`public/thumbs`) se generan con `bun scripts/make-thumbs.ts`.

La app no tiene backend: es una página estática.

## Analíticas

Usa [Vercel Web Analytics](https://vercel.com/docs/analytics) (`@vercel/analytics`): visitas anónimas, sin cookies. Para ver los datos, actívalo en el proyecto de Vercel (pestaña *Analytics → Enable*); fuera de Vercel el componente no envía nada.
