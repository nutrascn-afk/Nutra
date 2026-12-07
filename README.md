# Nutra

Nutra es una aplicación web estática, adaptable a móvil y preparada para GitHub Pages. No requiere Expo ni un servidor de aplicación.

## Publicación

El flujo de GitHub Actions en `.github/workflows/pages.yml` publica el contenido de `site/` cada vez que se actualiza `main`. Tras habilitar Pages en el repositorio, la dirección del sitio será `https://nutrascn-afk.github.io/Nutra/`.

## Añadir a la pantalla de inicio del iPhone

1. Abre el sitio con Safari.
2. Toca **Compartir**.
3. Selecciona **Añadir a pantalla de inicio** y confirma.

La aplicación incluye un manifiesto instalable, icono, modo de pantalla completa y caché del shell para abrir la interfaz sin conexión después de la primera visita.

> El código Expo original era la plantilla de inicio y no incluía funciones de nutrición. Esta migración mantiene el alcance de esa plantilla y prepara la experiencia web; no implementa registro de alimentos ni almacenamiento de datos personales.
