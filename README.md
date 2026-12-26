# Nutra

Aplicación de nutrición personal. El repositorio conserva el código fuente de la app y publica su versión web estática en GitHub Pages.

## Sitio

https://nutrascn-afk.github.io/Nutra/

En iPhone: abre el enlace en Safari, toca **Compartir** y selecciona **Añadir a pantalla de inicio**.

## Arquitectura

- **GitHub Pages** publica la aplicación web estática.
- **Supabase** proporciona autenticación, base de datos, almacenamiento y Edge Functions.
- La app llama directamente a las funciones de Supabase mediante el cliente oficial; no necesita Expo Hosting, EAS Deploy ni una URL `expo.app`.
- Las claves privadas permanecen en el servidor y nunca se incorporan al bundle web.

## Desarrollo

```bash
npm ci
npm run web
```

Para generar la web estática que publica GitHub Pages:

```bash
npm run build:web
```

GitHub Actions publica automáticamente la web al actualizar `main`.

## Configuración de GitHub Actions

En **Settings → Secrets and variables → Actions**:

- Variables: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y, si el proyecto cambia, `SUPABASE_PROJECT_REF`.
- Secretos: `SUPABASE_ACCESS_TOKEN`, `GEMINI_API_KEY` y, si hay moderadores, `COMMUNITY_MODERATOR_EMAILS`.

El flujo `Publicar funciones de Nutra en Supabase` despliega las Edge Functions cuando cambian sus archivos. El token de acceso solo se utiliza en GitHub Actions, nunca en la aplicación.

## Funciones y secretos de Supabase

Se despliegan estas funciones con JWT obligatorio:

- `analyze-dish`
- `community`
- `moderate-content`
- `moderation-queue`

Configura en Supabase los secretos de servidor que necesiten las funciones, especialmente `GEMINI_API_KEY` y `COMMUNITY_MODERATOR_EMAILS`. No pongas claves privadas en variables públicas ni en el código de la app.

GitHub Pages sirve solo archivos estáticos; toda operación de servidor se ejecuta en Supabase Edge Functions.
