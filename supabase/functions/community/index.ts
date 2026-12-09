import { withSupabase } from "npm:@supabase/server";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function displayName(value: unknown, claims: Record<string, unknown>) {
  const metadata = claims.user_metadata && typeof claims.user_metadata === "object"
    ? claims.user_metadata as Record<string, unknown>
    : {};
  const email = typeof claims.email === "string" ? claims.email : "";
  const supplied = typeof value === "string" ? value.trim() : "";
  const metadataName = typeof metadata.display_name === "string" ? metadata.display_name.trim()
    : typeof metadata.name === "string" ? metadata.name.trim() : "";
  return (supplied || metadataName || email.split("@")[0] || "Usuario Nutra").slice(0, 60) || "Usuario Nutra";
}

async function ensureProfile(admin: any, userId: string, value: unknown, claims: Record<string, unknown>) {
  const { data: existing, error: lookupError } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (lookupError || existing) return lookupError;
  const metadata = claims.user_metadata && typeof claims.user_metadata === "object" ? claims.user_metadata as Record<string, unknown> : {};
  const requestedUsername = typeof metadata.username === "string" ? metadata.username.trim().toLowerCase() : "";
  const safeUsername = /^[a-z0-9_]{3,24}$/.test(requestedUsername) ? requestedUsername : `usuario_${userId.replace(/-/g, "").slice(0, 8)}`;
  const { error } = await admin.from("profiles").insert({ id: userId, display_name: displayName(value, claims), username: safeUsername });
  return error;
}

async function handleAction(body: Record<string, unknown>, admin: any, userId: string, claims: Record<string, unknown>) {
  const action = String(body.action || "");

  if (action === "ensure_profile") {
    const error = await ensureProfile(admin, userId, body.authorName, claims);
    if (error) {
      console.error("ensure_profile failed", error);
      return json({ message: "No se pudo preparar tu perfil de amigos." }, 502);
    }
    return json({ ready: true });
  }

  if (action === "set_avatar") {
    const ensureError = await ensureProfile(admin, userId, undefined, claims);
    if (ensureError) {
      console.error("set_avatar profile preparation failed", ensureError);
      return json({ message: "No se pudo preparar tu perfil para guardar la foto." }, 502);
    }
    const avatarPath = body.avatarPath;
    if (avatarPath !== null && (typeof avatarPath !== "string" || !avatarPath.startsWith(userId + "/") || avatarPath.includes("..") || avatarPath.length > 300)) {
      return json({ message: "La ruta de la foto no es válida." }, 400);
    }
    const { error } = await admin.from("profiles").update({ avatar_path: avatarPath }).eq("id", userId);
    if (error) {
      console.error("set_avatar failed", error);
      return json({ message: "No se pudo guardar la foto en tu perfil." }, 502);
    }
    return json({ saved: true, avatarPath });
  }

  if (action === "profile_stats") {
    const { data: relations, error } = await admin.from("friendships")
      .select("requester_id,addressee_id,status")
      .or("requester_id.eq." + userId + ",addressee_id.eq." + userId);
    if (error) {
      console.error("profile stats failed", error);
      return json({ message: "No se pudieron cargar tus seguidores." }, 502);
    }
    const rows = relations || [];
    const accepted = rows.filter((item: any) => item.status === "accepted");
    const followingRows = rows.filter((item: any) => item.requester_id === userId && item.status === "pending");
    const followerRows = rows.filter((item: any) => item.addressee_id === userId && item.status === "pending");
    const followingIds = [...new Set([
      ...accepted.map((item: any) => item.requester_id === userId ? item.addressee_id : item.requester_id),
      ...followingRows.map((item: any) => item.addressee_id),
    ])];
    const followers = new Set([
      ...accepted.map((item: any) => item.requester_id === userId ? item.addressee_id : item.requester_id),
      ...followerRows.map((item: any) => item.requester_id),
    ]);
    return json({ followers: followers.size, following: followingIds.length, followingIds });
  }

  if (action === "discover_people") {
    const { data: people, error } = await admin.from("profiles")
      .select("id,display_name,username,avatar_path")
      .eq("is_private", false)
      .neq("id", userId)
      .order("username", { ascending: true })
      .limit(6);
    if (error) {
      console.error("discover_people failed", error);
      return json({ message: "No se pudieron cargar los perfiles." }, 502);
    }
    const { data: relations, error: relationError } = await admin.from("friendships")
      .select("requester_id,addressee_id,status")
      .or("requester_id.eq." + userId + ",addressee_id.eq." + userId);
    if (relationError) return json({ message: "No se pudieron comprobar las relaciones." }, 502);
    const known = relations || [];
    return json({ people: (people || []).map((person: any) => {
      const relation = known.find((item: any) => item.requester_id === person.id || item.addressee_id === person.id);
      return { ...person, relation: relation ? (relation.status === "accepted" ? "friends" : relation.requester_id === userId ? "sent" : "received") : "none" };
    }) });
  }

  if (action === "search_people") {
    const query = typeof body.query === "string" ? body.query.trim().slice(0, 60).replace(/[%_]/g, "") : "";
    if (query.length < 2) return json({ people: [] });
    const { data: people, error } = await admin.from("profiles")
      .select("id,display_name,username,avatar_path")
      .eq("is_private", false)
      .neq("id", userId)
      .ilike("username", query)
      .order("username", { ascending: true })
      .limit(20);
    if (error) {
      console.error("search_people failed", error);
      return json({ message: "No se pudo buscar usuarios." }, 502);
    }
    const { data: relations, error: relationError } = await admin.from("friendships")
      .select("requester_id,addressee_id,status")
      .or("requester_id.eq." + userId + ",addressee_id.eq." + userId);
    if (relationError) {
      console.error("search_people relations failed", relationError);
      return json({ message: "No se pudieron comprobar las amistades." }, 502);
    }
    const known = relations || [];
    return json({ people: (people || []).map((person: any) => {
      const relation = known.find((item: any) => item.requester_id === person.id || item.addressee_id === person.id);
      return {
        ...person,
        relation: relation ? (relation.status === "accepted" ? "friends" : relation.requester_id === userId ? "sent" : "received") : "none",
      };
    }) });
  }

  if (action === "send_friend_request" || action === "respond_friend_request" || action === "remove_friend") {
    const friendId = typeof body.friendId === "string" ? body.friendId : "";
    if (!uuidPattern.test(friendId) || friendId === userId) return json({ message: "Usuario no válido." }, 400);

    const { data: target, error: targetError } = await admin.from("profiles")
      .select("id,is_private")
      .eq("id", friendId)
      .maybeSingle();
    if (targetError) {
      console.error("friend target lookup failed", targetError);
      return json({ message: "No se pudo comprobar el usuario." }, 502);
    }
    if (!target) return json({ message: "No se encontró ese usuario." }, 404);

    if (action === "remove_friend") {
      const { error } = await admin.from("friendships").delete().or(
        "and(requester_id.eq." + userId + ",addressee_id.eq." + friendId + "),and(requester_id.eq." + friendId + ",addressee_id.eq." + userId + ")",
      );
      if (error) {
        console.error("remove_friend failed", error);
        return json({ message: "No se pudo eliminar la amistad." }, 502);
      }
      return json({ removed: true });
    }

    if (action === "send_friend_request") {
      const { data: existing, error } = await admin.from("friendships")
        .select("id,requester_id,addressee_id,status")
        .or(
          "and(requester_id.eq." + userId + ",addressee_id.eq." + friendId + "),and(requester_id.eq." + friendId + ",addressee_id.eq." + userId + ")",
        )
        .limit(1)
        .maybeSingle();
      if (error) {
        console.error("friendship lookup failed", error);
        return json({ message: "No se pudo comprobar la amistad." }, 502);
      }
      if (existing?.status === "accepted") return json({ sent: true, alreadyFriends: true });
      if (existing?.requester_id === friendId && existing?.status === "pending") {
        const { error: acceptError } = await admin.from("friendships")
          .update({ status: "accepted", accepted_at: new Date().toISOString() })
          .eq("id", existing.id);
        if (acceptError) {
          console.error("auto accept failed", acceptError);
          return json({ message: "No se pudo aceptar la solicitud recibida." }, 502);
        }
        return json({ sent: true, accepted: true });
      }
      if (existing?.requester_id === userId) return json({ sent: true, alreadyPending: true });
      const { error: insertError } = await admin.from("friendships").insert({
        requester_id: userId, addressee_id: friendId, status: "pending",
      });
      if (insertError) {
        console.error("send friend request failed", insertError);
        return json({ message: "No se pudo enviar la solicitud." }, 502);
      }
      return json({ sent: true });
    }

    if (body.accept === true) {
      const { data, error } = await admin.from("friendships")
        .update({ status: "accepted", accepted_at: new Date().toISOString() })
        .eq("requester_id", friendId)
        .eq("addressee_id", userId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("accept friend request failed", error);
        return json({ message: "No se pudo aceptar la solicitud." }, 502);
      }
      if (!data) return json({ message: "Esta solicitud ya no está pendiente." }, 404);
      return json({ accepted: true });
    }

    const { data, error } = await admin.from("friendships").delete()
      .eq("requester_id", friendId)
      .eq("addressee_id", userId)
      .eq("status", "pending")
      .select("id");
    if (error) {
      console.error("reject friend request failed", error);
      return json({ message: "No se pudo rechazar la solicitud." }, 502);
    }
    return json({ accepted: false, rejected: Boolean(data?.length) });
  }

  if (action === "set_friend_sharing") {
    if (typeof body.enabled !== "boolean") return json({ message: "Ajuste de privacidad no válido." }, 400);
    const profileError = await ensureProfile(admin, userId, undefined, claims);
    if (profileError) {
      console.error("set sharing profile failed", profileError);
      return json({ message: "No se pudo preparar tu perfil." }, 502);
    }
    const { error } = await admin.from("profiles")
      .update({ share_meals_with_friends: body.enabled })
      .eq("id", userId);
    if (error) {
      console.error("set sharing failed", error);
      return json({ message: "No se pudo guardar la privacidad." }, 502);
    }
    return json({ enabled: body.enabled });
  }

  if (action === "friends_overview") {
    const { data: relations, error } = await admin.from("friendships")
      .select("requester_id,addressee_id,status")
      .eq("status", "accepted")
      .or("requester_id.eq." + userId + ",addressee_id.eq." + userId);
    if (error) {
      console.error("friends overview failed", error);
      return json({ message: "No se pudieron cargar tus amigos." }, 502);
    }
    const friendIds = [...new Set((relations || []).map((item: any) =>
      item.requester_id === userId ? item.addressee_id : item.requester_id
    ))];
    let friends: any[] = [];
    if (friendIds.length) {
      const result = await admin.from("profiles")
        .select("id,display_name,username,avatar_path,share_meals_with_friends")
        .in("id", friendIds)
        .order("display_name", { ascending: true });
      if (result.error) {
        console.error("friends profiles failed", result.error);
        return json({ message: "No se pudieron cargar los perfiles de tus amigos." }, 502);
      }
      friends = result.data || [];
    }

    const { data: incomingRelations, error: incomingError } = await admin.from("friendships")
      .select("requester_id")
      .eq("addressee_id", userId)
      .eq("status", "pending");
    if (incomingError) {
      console.error("incoming requests failed", incomingError);
      return json({ message: "No se pudieron cargar las solicitudes recibidas." }, 502);
    }
    const incomingIds = [...new Set((incomingRelations || []).map((item: any) => item.requester_id))];
    let incoming: any[] = [];
    if (incomingIds.length) {
      const result = await admin.from("profiles")
        .select("id,display_name,username,avatar_path")
        .in("id", incomingIds);
      if (result.error) {
        console.error("incoming profiles failed", result.error);
        return json({ message: "No se pudieron cargar los perfiles de las solicitudes." }, 502);
      }
      incoming = result.data || [];
    }
    const { data: me, error: meError } = await admin.from("profiles")
      .select("share_meals_with_friends")
      .eq("id", userId)
      .maybeSingle();
    if (meError) {
      console.error("my profile lookup failed", meError);
      return json({ message: "No se pudo cargar tu configuración de privacidad." }, 502);
    }
    return json({ friends, incoming, sharing: Boolean(me?.share_meals_with_friends) });
  }

  if (action === "friend_detail") {
    const friendId = typeof body.friendId === "string" ? body.friendId : "";
    if (!uuidPattern.test(friendId) || friendId === userId) return json({ message: "Usuario no válido." }, 400);
    const { data: relation, error: relationError } = await admin.from("friendships")
      .select("id")
      .eq("status", "accepted")
      .or(
        "and(requester_id.eq." + userId + ",addressee_id.eq." + friendId + "),and(requester_id.eq." + friendId + ",addressee_id.eq." + userId + ")",
      )
      .limit(1)
      .maybeSingle();
    if (relationError) {
      console.error("friend detail relation failed", relationError);
      return json({ message: "No se pudo comprobar la amistad." }, 502);
    }
    if (!relation) return json({ message: "Solo puedes ver el progreso de amigos aceptados." }, 403);

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("id,display_name,share_meals_with_friends")
      .eq("id", friendId)
      .maybeSingle();
    if (profileError) {
      console.error("friend detail profile failed", profileError);
      return json({ message: "No se pudo abrir el perfil." }, 502);
    }
    if (!profile) return json({ message: "Perfil no encontrado." }, 404);
    if (!profile.share_meals_with_friends) return json({ profile, shared: false, meals: [], progress: null });

    const { data: accountData, error: dataError } = await admin.from("user_data")
      .select("payload")
      .eq("user_id", friendId)
      .maybeSingle();
    if (dataError) {
      console.error("friend detail data failed", dataError);
      return json({ message: "No se pudo cargar el progreso compartido." }, 502);
    }
    const payload = accountData?.payload && typeof accountData.payload === "object" ? accountData.payload : {};
    const saved = (payload as Record<string, unknown>)["nutra-data.json"];
    const history = saved && typeof saved === "object"
      ? (saved as Record<string, unknown>).mealHistory
      : null;
    const mealHistory = history && typeof history === "object" ? history as Record<string, unknown> : {};
    const days = Object.keys(mealHistory).sort();
    const meals = days.flatMap((day) => {
      const dayMeals = mealHistory[day];
      return (Array.isArray(dayMeals) ? dayMeals : []).map((meal: any) => ({
        day,
        id: typeof meal?.id === "string" ? meal.id : undefined,
        name: String(meal?.name || "Comida").slice(0, 100),
        category: String(meal?.category || "").slice(0, 40),
        grams: Number(meal?.grams) || 0,
        calories: Number(meal?.calories) || 0,
        protein: Number(meal?.protein) || 0,
        carbs: Number(meal?.carbs) || 0,
        fat: Number(meal?.fat) || 0,
        micronutrients: meal?.micronutrients && typeof meal.micronutrients === "object" ? meal.micronutrients : {},
      }));
    });
    const recentDays = days.slice(-7);
    const recentMeals = meals.filter((meal: any) => recentDays.includes(meal.day));
    const totals = recentMeals.reduce((sum: any, meal: any) => ({
      calories: sum.calories + meal.calories,
      protein: sum.protein + meal.protein,
      carbs: sum.carbs + meal.carbs,
      fat: sum.fat + meal.fat,
    }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
    const savedProfile = (payload as Record<string, unknown>)["nutra-profile.json"];
    const profileData = savedProfile && typeof savedProfile === "object" ? savedProfile as Record<string, unknown> : {};
    const weightHistory = profileData.weightHistory && typeof profileData.weightHistory === "object"
      ? profileData.weightHistory : {};
    return json({
      profile, shared: true, meals, mealHistory, weightHistory,
      measurementSystem: profileData.measurementSystem === "imperial" ? "imperial" : "metric",
      progress: { days: recentDays.length, ...totals },
    });
  }

  return json({ message: "Acción de amistad desconocida." }, 400);
}

Deno.serve(withSupabase({ auth: "user" }, async (request: Request, ctx: any) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ message: "Método no permitido." }, 405);
  // @supabase/server exposes the verified user identity as userClaims.id,
  // while the full JWT claims (including sub and user_metadata) are in jwtClaims.
  // Support both shapes so valid password sessions are not rejected as signed out.
  const claims = (ctx.jwtClaims || ctx.userClaims || {}) as Record<string, unknown>;
  const userId = typeof claims.sub === "string" ? claims.sub
    : typeof claims.id === "string" ? claims.id : "";
  if (!uuidPattern.test(userId)) return json({ message: "Inicia sesión para utilizar Amigos." }, 401);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 20000) return json({ message: "La solicitud es demasiado grande." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ message: "La solicitud no contiene un JSON válido." }, 400);
  }
  if (!body || typeof body.action !== "string") return json({ message: "Acción no válida." }, 400);
  try {
    return await handleAction(body, ctx.supabaseAdmin, userId, claims);
  } catch (error) {
    console.error("community function unexpected error", error);
    return json({ message: "Ha ocurrido un error al procesar la acción de amigos." }, 500);
  }
}));
