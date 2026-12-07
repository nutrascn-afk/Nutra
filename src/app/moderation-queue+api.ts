import { hasValidNutraSession } from '../data/requireNutraSession';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Settings = { url: string; publishableKey: string; serviceKey: string; moderators: Set<string> };
type User = { id: string; email?: string };

function getSettings(): Settings | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)?.trim();
  const moderatorEmails = process.env.COMMUNITY_MODERATOR_EMAILS || process.env.EXPO_PUBLIC_COMMUNITY_MODERATOR_EMAILS || '';
  const moderators = new Set(moderatorEmails.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean));
  return url && publishableKey && serviceKey && moderators.size ? { url, publishableKey, serviceKey, moderators } : null;
}

function headers(settings: Settings, extra: Record<string, string> = {}) {
  return {
    apikey: settings.serviceKey,
    ...(!settings.serviceKey.startsWith('sb_secret_') ? { Authorization: `Bearer ${settings.serviceKey}` } : {}),
    ...extra,
  };
}

async function db(settings: Settings, path: string, init: RequestInit = {}) {
  return fetch(`${settings.url}${path}`, {
    ...init,
    headers: headers(settings, {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string> | undefined),
    }),
  });
}

async function moderator(request: Request, settings: Settings): Promise<User | null> {
  if (!await hasValidNutraSession(request)) return null;
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return null;
  try {
    const response = await fetch(`${settings.url}/auth/v1/user`, { headers: { apikey: settings.publishableKey, Authorization: `Bearer ${token}` } });
    if (!response.ok) return null;
    const user = await response.json() as User;
    return user.email && settings.moderators.has(user.email.toLowerCase()) ? user : null;
  } catch { return null; }
}

function unavailable() {
  const missing: string[] = [];
  if (!process.env.EXPO_PUBLIC_SUPABASE_URL?.trim()) missing.push('EXPO_PUBLIC_SUPABASE_URL');
  if (!process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) missing.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  if (!(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)?.trim()) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!(process.env.COMMUNITY_MODERATOR_EMAILS || process.env.EXPO_PUBLIC_COMMUNITY_MODERATOR_EMAILS)?.trim()) missing.push('COMMUNITY_MODERATOR_EMAILS');
  const message = missing.length
    ? `Falta configurar en el servidor: ${missing.join(', ')}.`
    : 'La moderación no está configurada correctamente en el servidor.';
  return Response.json({ message }, { status: 503 });
}

function denied() {
  return Response.json({ message: 'Esta cuenta no tiene permiso para revisar reportes.' }, { status: 403 });
}

async function fetchJson(settings: Settings, path: string) {
  const response = await db(settings, path);
  if (!response.ok) throw new Error('database');
  return response.json();
}

export async function GET(request: Request) {
  const settings = getSettings();
  if (!settings) return unavailable();
  if (!await moderator(request, settings)) return denied();
  try {
    const reports = await fetchJson(settings, '/rest/v1/content_reports?select=id,reporter_id,recipe_id,comment_id,reported_user_id,target_ref,reason,status,created_at&status=in.(open,reviewing)&order=created_at.asc&limit=100');
    const result = await Promise.all((reports as Record<string, unknown>[]).map(async (report) => {
      const reference = typeof report.target_ref === 'string' ? report.target_ref : '';
      const recipeId = typeof report.recipe_id === 'string' ? report.recipe_id : reference.match(/recipe:([0-9a-f-]{36})/i)?.[1] || '';
      const commentId = typeof report.comment_id === 'string' ? report.comment_id : reference.match(/comment:([0-9a-f-]{36})/i)?.[1] || '';
      let target: Record<string, unknown> | null = null;
      if (uuidPattern.test(recipeId)) {
        const rows = await fetchJson(settings, `/rest/v1/recipes?id=eq.${recipeId}&select=id,title,author_name,ingredients,instructions,image_path,moderation_status,is_public&limit=1`);
        if (rows[0]) target = { kind: 'recipe', ...rows[0] };
      } else if (uuidPattern.test(commentId)) {
        const rows = await fetchJson(settings, `/rest/v1/recipe_comments?id=eq.${commentId}&select=id,recipe_id,author_name,body,moderation_status&limit=1`);
        if (rows[0]) target = { kind: 'comment', ...rows[0] };
      }
      return { ...report, target };
    }));
    return Response.json({ reports: result });
  } catch {
    return Response.json({ message: 'No se pudieron cargar los reportes.' }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const settings = getSettings();
  if (!settings) return unavailable();
  const user = await moderator(request, settings);
  if (!user) return denied();
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return Response.json({ message: 'La solicitud no es válida.' }, { status: 400 }); }
  const reportId = typeof body.reportId === 'string' ? body.reportId : '';
  const action = typeof body.action === 'string' ? body.action : '';
  if (!uuidPattern.test(reportId) || !['reviewing', 'resolve', 'dismiss', 'remove'].includes(action)) return Response.json({ message: 'La acción de moderación no es válida.' }, { status: 400 });
  try {
    const found = await fetchJson(settings, `/rest/v1/content_reports?id=eq.${reportId}&select=id,target_ref,recipe_id,comment_id,status&limit=1`);
    const report = found[0] as Record<string, unknown> | undefined;
    if (!report) return Response.json({ message: 'No se encontró el reporte.' }, { status: 404 });
    if (action === 'remove') {
      const ref = typeof report.target_ref === 'string' ? report.target_ref : '';
      const recipeId = typeof report.recipe_id === 'string' ? report.recipe_id : ref.match(/recipe:([0-9a-f-]{36})/i)?.[1] || '';
      const commentId = typeof report.comment_id === 'string' ? report.comment_id : ref.match(/comment:([0-9a-f-]{36})/i)?.[1] || '';
      let removed = false;
      if (uuidPattern.test(recipeId)) {
        const response = await db(settings, `/rest/v1/recipes?id=eq.${recipeId}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ is_public: false, moderation_status: 'removed', moderation_note: 'Retirada tras revisión de reporte.' }) });
        removed = response.ok;
      } else if (uuidPattern.test(commentId)) {
        const response = await db(settings, `/rest/v1/recipe_comments?id=eq.${commentId}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ moderation_status: 'removed' }) });
        removed = response.ok;
      }
      if (!removed) return Response.json({ message: 'Este reporte no contiene una receta o comentario compartido que se pueda retirar desde aquí.' }, { status: 422 });
    }
    const status = action === 'reviewing' ? 'reviewing' : action === 'dismiss' ? 'dismissed' : 'resolved';
    const update = await db(settings, `/rest/v1/content_reports?id=eq.${reportId}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status }) });
    if (!update.ok) return Response.json({ message: 'No se pudo actualizar el reporte.' }, { status: 502 });
    return Response.json({ updated: true, status, reviewer: user.id });
  } catch {
    return Response.json({ message: 'No se pudo completar la revisión.' }, { status: 502 });
  }
}
