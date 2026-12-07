# Preparar el backend de la comunidad de Nutra

Nutra ya incluye integración con Supabase Auth y sincronización privada de los datos de la cuenta. Hace falta crear/configurar el proyecto de Supabase, cargar la migración SQL y añadir la URL y la clave publicable a `.env` y a los entornos de EAS.

## Configuración necesaria

1. Crea un proyecto de Supabase y aplica en orden `migrations/20261026_community_core.sql`, `migrations/20261027_community_report_refs.sql`, `migrations/20261027_community_service_role_grants.sql` y `migrations/20261028_community_sharing.sql` desde el SQL Editor. Las últimas migraciones preparan reportes, permisos del servidor, nombres públicos de comentarios y el bucket de imágenes revisadas.
2. En Authentication → Providers → Email, activa el registro y **Confirm email**. El alta de cuenta usa el enlace de confirmación (`nutra://auth/callback`); la recuperación de contraseña se completa dentro de Nutra con el código OTP del correo y no depende de una página web o de un enlace de redirección.
3. En Authentication → URL Configuration → Redirect URLs, añade `nutra://auth/callback` para builds instaladas y `exp://**/--/auth/callback` para Expo Go durante desarrollo. La URL de redirección debe estar permitida para que los enlaces vuelvan a Nutra.
4. Configura SMTP propio antes de producción. El correo de prueba gestionado por Supabase tiene límites de envío y es solo para pruebas.
5. Copia la URL del proyecto y la clave **publishable** a `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` en `.env`, y también a los entornos locales/EAS que compilen la app. Nunca uses `service_role` en el bundle móvil.
6. Despliega `src/app/moderate-content+api.ts`, `src/app/community+api.ts`, `src/app/analyze-dish+api.ts` y `src/app/moderation-queue+api.ts` en EAS Hosting. En el entorno EAS **production** configura `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (o `SUPABASE_SECRET_KEY`), `COMMUNITY_MODERATOR_EMAILS`, `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. La clave administrativa de Supabase debe permanecer solo en el servidor, nunca en el bundle móvil ni en una variable `EXPO_PUBLIC_`. Para que EAS Hosting la incluya en el despliegue, usa visibilidad **Sensitive**, no **Secret**; EAS Hosting no despliega variables Secret. No compartas esta clave en el chat.
7. La app iOS/Android necesita `EXPO_PUBLIC_CONTENT_SAFETY_API_URL` con la URL base pública del servidor (sin barra final); añade esta variable al entorno de EAS antes de crear una build. Las recetas públicas, sus fotos y comentarios se revisan en el servidor antes de insertarse como aprobados. Si falta la clave de servidor, falla Gemini o no pasa la revisión, la publicación se bloquea.
8. El bucket `recipe-images` se crea con la migración `20261028_community_sharing.sql`. Sus lecturas son públicas para mostrar imágenes aprobadas; solo la API con clave administrativa puede subir o borrar imágenes.
9. Los likes se guardan en `recipe_likes` bajo RLS; recetas y comentarios aprobados se leen desde Supabase. Los reportes se guardan en la cola privada `content_reports`; las cuentas cuyo correo esté en `COMMUNITY_MODERATOR_EMAILS` pueden revisarlos desde Perfil → Cuenta y privacidad → Revisar reportes de la comunidad.
10. La copia privada de `user_data` no incluye imágenes locales de perfil ni datos detallados de salud. Las imágenes de recetas públicas se almacenan en el bucket comunitario después de la revisión.

## Comportamiento de seguridad esperado

- Publicaciones y comentarios pasan por moderación preventiva del servidor; si falla, no se muestran. La publicación entre cuentas requiere además la capa de persistencia y aprobación indicada arriba.
- Las fotos de recetas se envían al endpoint de Nutra y a Gemini exclusivamente para la revisión de seguridad, después del consentimiento del usuario. El endpoint no almacena la imagen. Las fotos de perfil permanecen locales y no se envían.
- Los reportes online se insertan en `content_reports` y quedan en una cola privada; no son visibles para otros usuarios. Solo las cuentas incluidas en `COMMUNITY_MODERATOR_EMAILS` pueden abrir la bandeja y resolver, descartar o retirar contenido.
- Los bloqueos deben ocultar contenido en la consulta del feed y bloquear comentarios nuevos.
- El cliente solo utiliza la clave pública `anon`; toda operación privilegiada se ejecuta en el servidor.

Hasta completar estos pasos, la app conserva el modo local anterior y no puede enviar correos ni sincronizar. Los reportes locales no se entregan a moderadores. Las recetas con foto se bloquean si el endpoint no está configurado, no responde o no aprueba la imagen.
