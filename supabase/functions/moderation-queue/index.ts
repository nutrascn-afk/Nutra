import { withSupabase } from "npm:@supabase/server";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isModerator(claims: Record<string, unknown>) {
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  const configured = Deno.env.get("COMMUNITY_MODERATOR_EMAILS") || "";
  const allowed = new Set(configured.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean));
  return Boolean(email && allowed.has(email));
}

Deno.serve(withSupabase({ auth: "user" }, async (request: Request, ctx: any) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!["GET", "POST"].includes(request.method)) return json({ message: "Método no permitido." }, 405);
  const claims = (ctx.jwtClaims || ctx.userClaims || {}) as Record<string, unknown>;
  const userId = typeof claims.sub === "string" ? claims.sub : typeof claims.id === "string" ? claims.id : "";
  if (!uuidPattern.test(userId) || !isModerator(claims)) return json({ message: "Esta cuenta no tiene permiso para revisar reportes." }, 403);
  const admin = ctx.supabaseAdmin;
  if (!admin) return json({ message: "La conexión administrativa de Supabase no está disponible." }, 503);

  if (request.method === "GET") {
    const { data: reports, error } = await admin.from("content_reports")
      .select("id,reporter_id,recipe_id,reported_user_id,target_ref,reason,status,created_at")
      .in("status", ["open", "reviewing"]).order("created_at", { ascending: true }).limit(100);
    if (error) {
      console.error("moderation queue load failed", error);
      return json({ message: "No se pudieron cargar los reportes." }, 502);
    }
    const result = await Promise.all((reports || []).map(async (report: Record<string, unknown>) => {
      const reference = typeof report.target_ref === "string" ? report.target_ref : "";
      const recipeId = typeof report.recipe_id === "string" ? report.recipe_id : reference.match(/recipe:([0-9a-f-]{36})/i)?.[1] || "";
      const commentId = typeof report.comment_id === "string" ? report.comment_id : reference.match(/comment:([0-9a-f-]{36})/i)?.[1] || "";
      let target: Record<string, unknown> | null = null;
      if (uuidPattern.test(commentId)) {
        const { data } = await admin.from("recipe_comments").select("id,recipe_id,author_name,body,moderation_status").eq("id", commentId).maybeSingle();
        if (data) target = { kind: "comment", ...data };
      } else if (uuidPattern.test(recipeId)) {
        const { data } = await admin.from("recipes").select("id,title,author_name,ingredients,instructions,image_path,moderation_status,is_public").eq("id", recipeId).maybeSingle();
        if (data) target = { kind: "recipe", ...data };
      }
      return { ...report, target };
    }));
    return json({ reports: result });
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 10_000) return json({ message: "La solicitud es demasiado grande." }, 413);
    body = JSON.parse(raw);
  } catch { return json({ message: "La solicitud no es válida." }, 400); }
  const reportId = typeof body.reportId === "string" ? body.reportId : "";
  const action = typeof body.action === "string" ? body.action : "";
  if (!uuidPattern.test(reportId) || !["reviewing", "resolve", "dismiss", "remove"].includes(action)) return json({ message: "La acción de moderación no es válida." }, 400);

  const { data: report, error: reportError } = await admin.from("content_reports")
    .select("id,target_ref,recipe_id,status").eq("id", reportId).maybeSingle();
  if (reportError) {
    console.error("moderation report lookup failed", reportError);
    return json({ message: "No se pudo consultar el reporte." }, 502);
  }
  if (!report) return json({ message: "No se encontró el reporte." }, 404);

  if (action === "remove") {
    const reference = typeof report.target_ref === "string" ? report.target_ref : "";
    const recipeId = typeof report.recipe_id === "string" ? report.recipe_id : reference.match(/recipe:([0-9a-f-]{36})/i)?.[1] || "";
    const commentId = typeof report.comment_id === "string" ? report.comment_id : reference.match(/comment:([0-9a-f-]{36})/i)?.[1] || "";
    let removed = false;
    if (uuidPattern.test(commentId)) {
      const { error } = await admin.from("recipe_comments").update({ moderation_status: "removed" }).eq("id", commentId);
      removed = !error;
    } else if (uuidPattern.test(recipeId)) {
      const { error } = await admin.from("recipes").update({ is_public: false, moderation_status: "removed", moderation_note: "Retirada tras revisión de reporte." }).eq("id", recipeId);
      removed = !error;
    }
    if (!removed) return json({ message: "Este reporte no contiene una receta o comentario compartido que se pueda retirar desde aquí." }, 422);
  }
  const status = action === "reviewing" ? "reviewing" : action === "dismiss" ? "dismissed" : "resolved";
  const { error: updateError } = await admin.from("content_reports").update({ status }).eq("id", reportId);
  if (updateError) {
    console.error("moderation report update failed", updateError);
    return json({ message: "No se pudo actualizar el reporte." }, 502);
  }
  return json({ updated: true, status, reviewer: userId });
}));
