# El Linde del Velo en luminoso: qué cambia en la escena (19 oct 2026)

Crid4m ha aprobado pasar el Linde a los fondos de día y la compañía nueva (Lineage 2 × Aion 2): «no atraeremos a gente joven y con energía con todo tan oscuro». Bocetos y capturas en `docs/previews/mmo/bocetos-luminosos-2026-10-19/hoja.html`.

Claude no ha tocado `mmo.html` porque Codex lo estaba cambiando (la ráfaga por aporte). Todo lo demás está listo.

## Lo que ya está preparado

- **Fondos nuevos**, mismos nombres que los actuales, en `biblioteca/imagenes/mmo/luminoso/`: `refugio.png`, `bosque.png`, `cantera.png`, `marisma.png` (1920 × 1088). El cambio es copiarlos encima de los de `biblioteca/imagenes/mmo/` (los oscuros quedan en el historial de git).
- **Personajes nuevos** en `biblioteca/imagenes/mmo/avatares/` (WebP, 900 px de alto, recortados al contorno como los anteriores): `portadora-lumbre.webp`, `rasgavelos.webp`, `cantora-faroles.webp`, `guardiana-ambar.webp`, `despertador-eco.webp`, `cartografo-grieta.webp`. Portadora, Rasgavelos y Cartógrafo, recortados con IA (gpt-image-1.5, fondo transparente); los otros tres, en local (fondo liso). Los antiguos siguen en la carpeta.

## Los cambios en `mmo.html`

```js
const AVATARES = ['portadora-lumbre.webp', 'rasgavelos.webp', 'cantora-faroles.webp', 'guardiana-ambar.webp', 'despertador-eco.webp', 'cartografo-grieta.webp'];
// Faroles pintados en la Marisma nueva (coordenadas de la escena 1920 × 1080):
const PUESTOS_FAROLES = [[430, 741, 170], [1022, 581, 110], [1578, 731, 165], [1440, 581, 110]];
```

Y en la ráfaga de cada aporte (`pintarRafaga`), los orígenes de la Fronda y las Canteras apuntan a sitios del cuadro oscuro. En los nuevos:

| Lugar | Origen propuesto | Qué hay ahí |
|---|---|---|
| Fronda Ámbar | `[928, 500]` | La puerta del santuario en el árbol |
| Canteras del Eco | `[835, 326]` | El rostro del coloso («despertar a los colosos») |
| Marisma | `PUESTOS_FAROLES[…]` | Sin cambios: ya usa los faroles |

## Comprobado con una copia (`biblioteca/overlays/mmo-luminoso.html`, sin guardar en git)

Calma, expedición en la Fronda, Canteras, Marisma y victoria a 1920 × 1080 en modo demo con cielo de día: textos legibles gracias a la viñeta oscura de los bordes. A revisar:

- El subtítulo de la victoria («El Velo cede ante la compañía») se lee peor sobre el santuario claro.
- Los cielos `noche` y `tormenta` oscurecen bastante los fondos nuevos.
- El Cartógrafo perdió el mapa holográfico al recortarlo con IA, y su pierna de atrás sigue algo pálida (ya venía así en el boceto).

La copia de prueba y `biblioteca/imagenes/mmo/luminoso/` se borran al integrar.
