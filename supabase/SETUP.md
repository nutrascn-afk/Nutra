# Backend de Nutra

Nutra utiliza Supabase Auth y sincronización privada de los datos. El análisis nutricional con Gemini se ejecuta en una Supabase Edge Function; la clave de Gemini nunca se incluye en el JavaScript público de GitHub Pages.

## Configuración

1. Crea un proyecto de Supabase y aplica en orden las migraciones `migrations/20261026_community_core.sql`, `migrations/20261027_community_report_refs.sql`, `migrations/20261027_community_service_role_grants.sql` y `migrations/20261028_community_sharing.sql` desde SQL Editor.
2. En Authentication → Providers → Email, activa el registro y **Confirm email**. En Authentication → URL Configuration → Redirect URLs, permite las URL de retorno que utiliza tu app publicada.
3. Configura SMTP propio si necesitas enviar correos de producción; el servicio de correo de prueba de Supabase tiene límites.
4. La app web pública necesita `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` durante la compilación de GitHub Pages. La clave publishable es pública; nunca pongas `service_role` o una clave secreta en el bundle.
5. Despliega `supabase/functions/analyze-dish/index.ts` como función Edge llamada `analyze-dish` en tu proyecto Supabase. Mantén activada la verificación JWT (opción predeterminada).
6. Guarda la clave de Gemini en **Supabase Dashboard → Edge Functions → Secrets**, con nombre exacto `GEMINI_API_KEY`. No la pegues en GitHub, en el código, ni en el chat. La función la lee desde el servidor.
7. Las funciones `moderate-content`, `community` y `moderation-queue` siguen usando el endpoint de servidor existente. Para ellas conserva `EXPO_PUBLIC_CONTENT_SAFETY_API_URL` y las variables de servidor EAS documentadas en la configuración de ese backend. El análisis de platos de la web ya no depende de EAS.
8. El bucket `recipe-images` se crea con la migración `20261028_community_sharing.sql`. Las lecturas de imágenes aprobadas son públicas; las operaciones de escritura se realizan desde el servidor.
9. Los likes se guardan en `recipe_likes` bajo RLS. Las recetas y comentarios aprobados se leen desde Supabase. Los reportes quedan en `content_reports`, una cola privada que solo pueden revisar las cuentas configuradas como moderadoras.

## Seguridad

- La clave de Gemini se conserva como secreto de servidor en Supabase.
- La función exige una sesión válida de Supabase y valida la descripción recibida.
- El análisis devuelve estimaciones nutricionales; no es una medición clínica.
- La clave administrativa de Supabase nunca se entrega al cliente.
