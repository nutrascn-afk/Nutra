import { hasValidNutraSession } from '../data/requireNutraSession';

const numericSchema = { type: 'number' };
const nutrientSchema = {
  type: 'object',
  properties: {
    vitaminA: numericSchema, vitaminC: numericSchema, vitaminD: numericSchema, vitaminE: numericSchema,
    vitaminB12: numericSchema, calcium: numericSchema, iron: numericSchema, potassium: numericSchema,
    magnesium: numericSchema, zinc: numericSchema,
  },
};
const analysisSchema = {
  type: 'object',
  required: ['dishName', 'ingredients', 'unrecognized', 'recommendation', 'confidence'],
  properties: {
    dishName: { type: 'string' },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'grams', 'inferred', 'calories', 'protein', 'carbs', 'fat', 'micronutrients'],
        properties: {
          name: { type: 'string' }, grams: { type: 'number' }, inferred: { type: 'boolean' },
          calories: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' },
          micronutrients: nutrientSchema,
        },
      },
    },
    unrecognized: { type: 'array', items: { type: 'string' } },
    recommendation: { type: 'string' },
    confidence: { type: 'string', enum: ['baja', 'media', 'alta'] },
  },
};

export async function POST(request: Request) {
  if (!(await hasValidNutraSession(request))) {
    return Response.json({ message: 'Inicia sesión para usar este servicio de Nutra.' }, { status: 401 });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: 'La IA aún no está configurada: falta GEMINI_API_KEY en el servidor.' }, { status: 503 });
  }

  let description: unknown;
  try {
    ({ description } = await request.json());
  } catch {
    return Response.json({ error: 'La solicitud no contiene un JSON válido.' }, { status: 400 });
  }
  if (typeof description !== 'string' || description.trim().length < 3 || description.length > 1500) {
    return Response.json({ error: 'Escribe una descripción de entre 3 y 1.500 caracteres.' }, { status: 400 });
  }

  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: [
          'Analiza descripciones de platos para una app nutricional. Responde solo con el esquema JSON solicitado.',
          'Separa todos los ingredientes comestibles mencionados. No inventes ingredientes ni cantidades exactas.',
          'Convierte medidas caseras a gramos y marca inferred=true cuando la cantidad se haya deducido o asumido.',
          'Devuelve calorías, proteína, carbohidratos, grasas y micronutrientes totales para los gramos de cada ingrediente, no por 100 g.',
          'Usa kcal, gramos para macros, mg para micronutrientes y µg para vitaminas A, D y B12. Incluye siempre las 10 claves vitaminA, vitaminC, vitaminD, vitaminE, vitaminB12, calcium, iron, potassium, magnesium y zinc. Si falta un dato, devuelve una estimación razonable según el alimento; si no es posible, devuelve 0 y no omitas la clave.',
          'Son estimaciones de alimentos genéricos, no afirmes precisión clínica. Distingue el peso cocido del crudo si la descripción lo permite.',
          'No incluyas sal, agua ni condimentos sin aporte energético; sí incluye aceites, salsas y aderezos mencionados.',
          'Si falta información, usa confianza baja y pide brevemente en recommendation el detalle necesario. Evita consejos médicos o juicios sobre el cuerpo.',
        ].join(' ') }] },
        contents: [{ role: 'user', parts: [{ text: description.trim() }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: analysisSchema,
          maxOutputTokens: 1800,
          temperature: 0.2,
        },
      }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const apiStatus = String(payload?.error?.status || response.status);
      const rawDetail = typeof payload?.error?.message === 'string' ? payload.error.message : '';
      const detail = rawDetail.replace(/AIza[\w-]+|AQ\.[\w.-]+/g, '[clave oculta]').slice(0, 240);
      const message = response.status === 401 || response.status === 403
        ? `Gemini no acepta la clave o no tiene habilitado el acceso (${apiStatus}). ${detail}`.trim()
        : response.status === 429
          ? `Gemini alcanzó un límite de uso (${apiStatus}). ${detail}`.trim()
          : `Gemini rechazó el análisis (${apiStatus}). ${detail}`.trim();
      return Response.json({ error: message }, { status: 502 });
    }
    const payload = await response.json();
    const outputText = payload.candidates?.[0]?.content?.parts?.find((part: any) => typeof part.text === 'string')?.text;
    if (typeof outputText !== 'string') return Response.json({ error: 'Gemini no devolvió un análisis utilizable.' }, { status: 502 });
    const analysis = JSON.parse(outputText);
    if (!Array.isArray(analysis.ingredients) || !analysis.ingredients.length) {
      return Response.json({ error: 'No se detectaron ingredientes. Añade más detalle al plato.' }, { status: 422 });
    }
    const safeNumber = (value: unknown) => Math.max(0, Math.min(100000, Number.isFinite(Number(value)) ? Number(value) : 0));
    const keys = ['vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminB12', 'calcium', 'iron', 'potassium', 'magnesium', 'zinc'];
    const ingredients = analysis.ingredients.slice(0, 20).map((ingredient: any) => ({
      name: String(ingredient.name || 'Ingrediente').slice(0, 100),
      grams: Math.max(1, Math.min(10000, Number.isFinite(Number(ingredient.grams)) ? Number(ingredient.grams) : 100)),
      inferred: Boolean(ingredient.inferred),
      calories: safeNumber(ingredient.calories), protein: safeNumber(ingredient.protein),
      carbs: safeNumber(ingredient.carbs), fat: safeNumber(ingredient.fat),
      micronutrients: Object.fromEntries(keys.map((key) => [key, ingredient.micronutrients?.[key] == null ? null : safeNumber(ingredient.micronutrients[key])])),
    }));
    return Response.json({
      dishName: String(analysis.dishName || 'Plato descrito').slice(0, 100), ingredients,
      unrecognized: Array.isArray(analysis.unrecognized) ? analysis.unrecognized.map((item: unknown) => String(item).slice(0, 80)).slice(0, 20) : [],
      recommendation: String(analysis.recommendation || '').slice(0, 400),
      confidence: ['baja', 'media', 'alta'].includes(analysis.confidence) ? analysis.confidence : 'baja',
    });
  } catch {
    return Response.json({ error: 'No se pudo contactar con Gemini. Comprueba la conexión e inténtalo de nuevo.' }, { status: 502 });
  }
}
