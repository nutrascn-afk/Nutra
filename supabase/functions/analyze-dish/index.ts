const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const nutrientSchema = {
  type: "object",
  properties: {
    vitaminA: { type: "number" }, vitaminC: { type: "number" }, vitaminD: { type: "number" },
    vitaminE: { type: "number" }, vitaminB12: { type: "number" }, calcium: { type: "number" },
    iron: { type: "number" }, potassium: { type: "number" }, magnesium: { type: "number" }, zinc: { type: "number" },
  },
};
const analysisSchema = {
  type: "object",
  required: ["dishName", "ingredients", "unrecognized", "recommendation", "confidence"],
  properties: {
    dishName: { type: "string" },
    ingredients: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "grams", "inferred", "calories", "protein", "carbs", "fat", "micronutrients"],
        properties: {
          name: { type: "string" }, grams: { type: "number" }, inferred: { type: "boolean" },
          calories: { type: "number" }, protein: { type: "number" }, carbs: { type: "number" },
          fat: { type: "number" }, micronutrients: nutrientSchema,
        },
      },
    },
    unrecognized: { type: "array", items: { type: "string" } },
    recommendation: { type: "string" },
    confidence: { type: "string", enum: ["baja", "media", "alta"] },
  },
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);

  // Supabase verifica el JWT antes de ejecutar la función (verify_jwt=true).
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "Falta configurar GEMINI_API_KEY en los secretos de Supabase." }, 503);

  let description: unknown;
  let imageBase64: unknown;
  let mimeType: unknown;
  try {
    ({ description, imageBase64, mimeType } = await request.json());
  } catch {
    return json({ error: "La solicitud no contiene un JSON válido." }, 400);
  }
  const cleanDescription = typeof description === "string" ? description.trim() : "";
  const hasImage = typeof imageBase64 === "string" && imageBase64.length > 0;
  if ((!hasImage && cleanDescription.length < 3) || cleanDescription.length > 1500) {
    return json({ error: "Escribe una descripción de hasta 1.500 caracteres o adjunta una foto." }, 400);
  }
  if (hasImage && (imageBase64.length > 9_000_000 || typeof mimeType !== "string" || !["image/jpeg", "image/png", "image/webp"].includes(mimeType))) {
    return json({ error: "La foto es demasiado grande o su formato no es compatible." }, 400);
  }

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: [
          "Analiza descripciones y fotos de platos para una app nutricional. Responde solo con el esquema JSON solicitado.",
          "Si recibes una foto, identifica únicamente los alimentos e ingredientes visibles; no inventes ingredientes ocultos. Estima la cantidad en gramos según la porción visible y marca inferred=true.",
          "Usa la descripción escrita como contexto adicional de la foto cuando se proporcione.",
          "Separa todos los ingredientes comestibles mencionados o identificables. No inventes cantidades exactas.",
          "Convierte medidas caseras a gramos y marca inferred=true cuando la cantidad se haya deducido o asumido.",
          "Devuelve calorías, proteína, carbohidratos, grasas y micronutrientes totales para los gramos de cada ingrediente, no por 100 g.",
          "Usa kcal, gramos para macros, mg para micronutrientes y µg para vitaminas A, D y B12. Incluye siempre vitaminA, vitaminC, vitaminD, vitaminE, vitaminB12, calcium, iron, potassium, magnesium y zinc. Si falta un dato, devuelve una estimación razonable según el alimento; si no es posible, devuelve 0.",
          "Son estimaciones genéricas, no afirmes precisión clínica. Distingue peso cocido del crudo si la descripción lo permite.",
          "No incluyas sal, agua ni condimentos sin aporte energético; sí incluye aceites, salsas y aderezos mencionados.",
          "Si falta información, usa confianza baja y pide brevemente en recommendation el detalle necesario. Evita consejos médicos.",
        ].join(" ") }] },
        contents: [{ role: "user", parts: [
          { text: cleanDescription || "Analiza esta foto de comida, identifica los ingredientes visibles y estima el peso de la porción." },
          ...(hasImage ? [{ inlineData: { mimeType, data: imageBase64 } }] : []),
        ] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: analysisSchema, maxOutputTokens: 1800, temperature: 0.2 },
      }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const apiStatus = String(payload?.error?.status || response.status);
      const rawDetail = typeof payload?.error?.message === "string" ? payload.error.message : "";
      const detail = rawDetail.replace(/AIza[\w-]+|AQ\.[\w.-]+/g, "[clave oculta]").slice(0, 240);
      const message = response.status === 401 || response.status === 403
        ? `Gemini no acepta la clave o no tiene habilitado el acceso (${apiStatus}). ${detail}`.trim()
        : response.status === 429
          ? `Gemini alcanzó un límite de uso (${apiStatus}). ${detail}`.trim()
          : `Gemini rechazó el análisis (${apiStatus}). ${detail}`.trim();
      return json({ error: message }, 502);
    }
    const payload = await response.json();
    const outputText = payload.candidates?.[0]?.content?.parts?.find((part: { text?: unknown }) => typeof part.text === "string")?.text;
    if (typeof outputText !== "string") return json({ error: "Gemini no devolvió un análisis utilizable." }, 502);
    const analysis = JSON.parse(outputText);
    if (!Array.isArray(analysis.ingredients) || !analysis.ingredients.length) {
      return json({ error: "No se detectaron ingredientes. Añade más detalle al plato." }, 422);
    }
    const safeNumber = (value: unknown) => Math.max(0, Math.min(100000, Number.isFinite(Number(value)) ? Number(value) : 0));
    const keys = ["vitaminA", "vitaminC", "vitaminD", "vitaminE", "vitaminB12", "calcium", "iron", "potassium", "magnesium", "zinc"];
    const ingredients = analysis.ingredients.slice(0, 20).map((ingredient: Record<string, unknown>) => {
      const micros = ingredient.micronutrients as Record<string, unknown> | undefined;
      return {
        name: String(ingredient.name || "Ingrediente").slice(0, 100),
        grams: Math.max(1, Math.min(10000, Number.isFinite(Number(ingredient.grams)) ? Number(ingredient.grams) : 100)),
        inferred: Boolean(ingredient.inferred),
        calories: safeNumber(ingredient.calories), protein: safeNumber(ingredient.protein),
        carbs: safeNumber(ingredient.carbs), fat: safeNumber(ingredient.fat),
        micronutrients: Object.fromEntries(keys.map((key) => [key, micros?.[key] == null ? null : safeNumber(micros[key])])),
      };
    });
    return json({
      dishName: String(analysis.dishName || "Plato descrito").slice(0, 100),
      ingredients,
      unrecognized: Array.isArray(analysis.unrecognized) ? analysis.unrecognized.map((item: unknown) => String(item).slice(0, 80)).slice(0, 20) : [],
      recommendation: String(analysis.recommendation || "").slice(0, 400),
      confidence: ["baja", "media", "alta"].includes(analysis.confidence) ? analysis.confidence : "baja",
    });
  } catch {
    return json({ error: "No se pudo contactar con Gemini. Comprueba la conexión e inténtalo de nuevo." }, 502);
  }
});
