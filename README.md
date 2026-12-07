# Nutra

Aplicación de nutrición personal. El repositorio conserva el código fuente de la app y publica su versión web estática en GitHub Pages.

## Sitio

https://nutrascn-afk.github.io/Nutra/

En iPhone: abre el enlace en Safari, toca **Compartir** y selecciona **Añadir a pantalla de inicio**.

## Desarrollo

```bash
npm ci
npm run web
```

Para generar la web estática que publica GitHub Pages:

```bash
npm run build:web
```

El flujo de GitHub Actions publica automáticamente `dist/` cada vez que se actualiza `main`.

## Configuración de GitHub Actions

En **Settings → Secrets and variables → Actions → Variables**, configura las variables públicas de Supabase y del servidor API que aparecen en `.env.example`. Estas direcciones y la clave publicable se incorporan a la web; nunca subas claves privadas como `GEMINI_API_KEY`, `OPENAI_API_KEY` ni una clave `service_role`.

GitHub Pages solo sirve archivos estáticos. Las llamadas de IA, comunidad y moderación necesitan la API externa indicada por `EXPO_PUBLIC_CONTENT_SAFETY_API_URL`; las rutas de servidor locales de Expo no se ejecutan en Pages.
