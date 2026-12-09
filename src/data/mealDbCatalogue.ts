import type { CommunityRecipe, MealSlot, RecipeMicros } from './socialRecipes';

const apiBase = 'https://www.themealdb.com/api/json/v1/1/search.php?f=';
const alphabet = 'abcdefghijklmnopqrstuvwxyz'.split('');
const targetImportedRecipes = 465;

type MealDbMeal = {
  idMeal?: string;
  strMeal?: string;
  strMealThumb?: string;
  strCategory?: string;
  strInstructions?: string;
  strSource?: string;
  strServings?: string;
  [key: string]: string | undefined;
};

type MealDbResponse = { meals?: MealDbMeal[] | null };

function mealSlotFor(meal: MealDbMeal): MealSlot {
  const category = (meal.strCategory || '').toLowerCase();
  if (category === 'breakfast') return 'Desayuno';
  if (category === 'starter') return 'Almuerzo';
  if (category === 'dessert' || category === 'side') return 'Merienda';
  const idNumber = Number(meal.idMeal || 0);
  return idNumber % 2 === 0 ? 'Comida' : 'Cena';
}

type IngredientProfile = { kcal: number; protein: number; carbs: number; fat: number; micros: RecipeMicros };
function profileForIngredient(rawName: string): IngredientProfile | null {
  const name = rawName.toLocaleLowerCase('en').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const profiles: { pattern: RegExp; value: IngredientProfile }[] = [
    { pattern: /lentil/, value: { kcal: 116, protein: 9, carbs: 20.1, fat: 0.4, micros: { vitaminA: 0, vitaminC: 1.5, vitaminE: 0.11, calcium: 19, iron: 3.3, potassium: 369, magnesium: 36, zinc: 1.3, phosphorus: 180, sugar: 1.8, fiber: 7.9, salt: 0.01, saturatedFat: 0.05 } } },
    { pattern: /chickpea|garbanzo/, value: { kcal: 164, protein: 8.9, carbs: 27.4, fat: 2.6, micros: { vitaminA: 1, vitaminC: 1.3, vitaminE: 0.35, calcium: 49, iron: 2.9, potassium: 291, magnesium: 48, zinc: 1.5, phosphorus: 168, sugar: 4.8, fiber: 7.6, salt: 0.02, saturatedFat: 0.27 } } },
    { pattern: /chicken|turkey/, value: { kcal: 120, protein: 22.5, carbs: 0, fat: 2.6, micros: { vitaminA: 6, vitaminC: 0, vitaminD: 0.1, vitaminE: 0.3, vitaminB12: 0.3, calcium: 15, iron: 1, potassium: 256, magnesium: 29, zinc: 1, phosphorus: 220, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: 0.7 } } },
    { pattern: /salmon/, value: { kcal: 206, protein: 22, carbs: 0, fat: 12.4, micros: { vitaminA: 12, vitaminC: 0, vitaminD: 11, vitaminE: 3.6, vitaminB12: 3.2, calcium: 9, iron: 0.3, potassium: 384, magnesium: 30, zinc: 0.4, phosphorus: 250, sugar: 0, fiber: 0, salt: 0.1, saturatedFat: 2.5 } } },
    { pattern: /beef|steak|veal/, value: { kcal: 196, protein: 29.1, carbs: 0, fat: 8, micros: { vitaminA: 0, vitaminC: 0, vitaminD: 0.1, vitaminE: 0.3, vitaminB12: 2.5, calcium: 12, iron: 2.6, potassium: 318, magnesium: 22, zinc: 5.4, phosphorus: 210, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: 3.2 } } },
    { pattern: /pork|bacon|ham/, value: { kcal: 196, protein: 27, carbs: 0, fat: 8, micros: { vitaminA: 2, vitaminC: 0, vitaminD: 0.5, vitaminE: 0.2, vitaminB12: 0.7, calcium: 15, iron: 1, potassium: 350, magnesium: 26, zinc: 2.4, phosphorus: 220, sugar: 0, fiber: 0, salt: 0.6, saturatedFat: 2.8 } } },
    { pattern: /egg/, value: { kcal: 155, protein: 12.6, carbs: 1.1, fat: 10.6, micros: { vitaminA: 160, vitaminD: 2, vitaminE: 1.05, vitaminB12: 1.1, calcium: 56, iron: 1.75, potassium: 138, magnesium: 12, zinc: 1.29, phosphorus: 198, sugar: 0.37, fiber: 0, salt: 0.36, saturatedFat: 3.27 } } },
    { pattern: /tomato/, value: { kcal: 18, protein: 0.9, carbs: 3.9, fat: 0.2, micros: { vitaminA: 42, vitaminC: 13.7, vitaminE: 0.54, calcium: 10, iron: 0.27, potassium: 237, magnesium: 11, zinc: 0.17, phosphorus: 24, sugar: 2.6, fiber: 1.2, salt: 0.01, saturatedFat: 0.03 } } },
    { pattern: /onion/, value: { kcal: 40, protein: 1.1, carbs: 9.3, fat: 0.1, micros: { vitaminC: 7.4, vitaminE: 0.02, calcium: 23, iron: 0.21, potassium: 146, magnesium: 10, zinc: 0.17, phosphorus: 29, sugar: 4.2, fiber: 1.7, salt: 0.01, saturatedFat: 0.04 } } },
    { pattern: /garlic/, value: { kcal: 149, protein: 6.4, carbs: 33.1, fat: 0.5, micros: { vitaminC: 31.2, calcium: 181, iron: 1.7, potassium: 401, magnesium: 25, zinc: 1.16, phosphorus: 153, sugar: 1, fiber: 2.1, salt: 0.02, saturatedFat: 0.09 } } },
    { pattern: /carrot/, value: { kcal: 41, protein: 0.9, carbs: 9.6, fat: 0.2, micros: { vitaminA: 835, vitaminC: 5.9, vitaminE: 0.66, calcium: 33, iron: 0.3, potassium: 320, magnesium: 12, zinc: 0.24, phosphorus: 35, sugar: 4.7, fiber: 2.8, salt: 0.17, saturatedFat: 0.03 } } },
    { pattern: /spinach/, value: { kcal: 23, protein: 2.9, carbs: 3.6, fat: 0.4, micros: { vitaminA: 469, vitaminC: 28.1, vitaminE: 2.03, calcium: 99, iron: 2.7, potassium: 558, magnesium: 79, zinc: 0.53, phosphorus: 49, sugar: 0.42, fiber: 2.2, salt: 0.2, saturatedFat: 0.06 } } },
    { pattern: /broccoli/, value: { kcal: 34, protein: 2.8, carbs: 6.6, fat: 0.4, micros: { vitaminA: 31, vitaminC: 89.2, vitaminE: 0.78, calcium: 47, iron: 0.73, potassium: 316, magnesium: 21, zinc: 0.41, phosphorus: 66, sugar: 1.7, fiber: 2.6, salt: 0.03, saturatedFat: 0.04 } } },
    { pattern: /potato/, value: { kcal: 87, protein: 1.9, carbs: 20.1, fat: 0.1, micros: { vitaminC: 13, vitaminE: 0.01, calcium: 5, iron: 0.31, potassium: 379, magnesium: 22, zinc: 0.3, phosphorus: 44, sugar: 1.2, fiber: 1.8, salt: 0.01, saturatedFat: 0.03 } } },
    { pattern: /rice/, value: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, micros: { vitaminE: 0.04, calcium: 10, iron: 0.2, potassium: 35, magnesium: 12, zinc: 0.49, phosphorus: 43, sugar: 0.05, fiber: 0.4, salt: 0.01, saturatedFat: 0.08 } } },
    { pattern: /pasta|spaghetti|macaroni/, value: { kcal: 158, protein: 5.8, carbs: 30.9, fat: 0.9, micros: { vitaminE: 0.1, calcium: 15, iron: 1.8, potassium: 96, magnesium: 18, zinc: 0.5, phosphorus: 58, sugar: 0.6, fiber: 1.8, salt: 0.01, saturatedFat: 0.2 } } },
    { pattern: /olive oil|oil/, value: { kcal: 884, protein: 0, carbs: 0, fat: 100, micros: { vitaminE: 14.4, calcium: 1, iron: 0.56, potassium: 1, phosphorus: 0, sugar: 0, fiber: 0, salt: 0.01, saturatedFat: 13.8 } } },
    { pattern: /milk|cream|yogurt|yoghurt|cheese/, value: { kcal: 61, protein: 3.2, carbs: 4.8, fat: 3.3, micros: { vitaminA: 27, vitaminD: 0.1, vitaminE: 0.1, vitaminB12: 0.4, calcium: 121, iron: 0.03, potassium: 155, magnesium: 12, zinc: 0.6, phosphorus: 95, sugar: 4.8, fiber: 0, salt: 0.1, saturatedFat: 2.1 } } },
    { pattern: /shrimp|prawn/, value: { kcal: 99, protein: 24, carbs: 0.2, fat: 0.3, micros: { vitaminB12: 1.1, calcium: 70, iron: 0.5, potassium: 264, magnesium: 39, zinc: 1.6, phosphorus: 220, sugar: 0, fiber: 0, salt: 0.2, saturatedFat: 0.1 } } },
    { pattern: /apple/, value: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2, micros: { vitaminA: 3, vitaminC: 4.6, vitaminE: 0.18, calcium: 6, iron: 0.12, potassium: 107, magnesium: 5, zinc: 0.04, phosphorus: 11, sugar: 10.4, fiber: 2.4, salt: 0, saturatedFat: 0.03 } } },
    { pattern: /banana/, value: { kcal: 89, protein: 1.1, carbs: 22.8, fat: 0.3, micros: { vitaminA: 3, vitaminC: 8.7, vitaminE: 0.1, calcium: 5, iron: 0.26, potassium: 358, magnesium: 27, zinc: 0.15, phosphorus: 22, sugar: 12.2, fiber: 2.6, salt: 0.01, saturatedFat: 0.11 } } },
  ];
  const matched = profiles.find(({ pattern }) => pattern.test(name))?.value;
  if (matched) return matched;
  // Fallbacks per 100 g para ingredientes sin perfil específico: se muestran como estimaciones.
  if (/apple|pear|banana|plantain|orange|lemon|lime|berry|strawberry|blueberry|raspberry|mango|pineapple|papaya|grape|peach|melon|watermelon|kiwi|fruit/.test(name)) {
    return { kcal: 55, protein: 0.8, carbs: 13, fat: 0.3, micros: { vitaminA: 5, vitaminC: 12, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 12, iron: 0.3, potassium: 180, magnesium: 12, zinc: 0.1, phosphorus: 20, sugar: 10, fiber: 2, salt: 0, saturatedFat: 0.05 } };
  }
  if (/vegetable|broccoli|cauliflower|cabbage|lettuce|cucumber|zucchini|aubergine|eggplant|pepper|onion|carrot|spinach|tomato|celery|mushroom|courgette|asparagus|green bean|pea|corn|pumpkin|squash|beet|radish|turnip|leek|kale/.test(name)) {
    return { kcal: 30, protein: 1.8, carbs: 5.5, fat: 0.3, micros: { vitaminA: 60, vitaminC: 20, vitaminD: 0, vitaminE: 0.5, vitaminB12: 0, calcium: 35, iron: 0.7, potassium: 240, magnesium: 20, zinc: 0.3, phosphorus: 40, sugar: 2.5, fiber: 2.5, salt: 0.05, saturatedFat: 0.05 } };
  }
  if (/lentil|bean|chickpea|pea|soy|soya|edamame|legume/.test(name)) {
    return { kcal: 130, protein: 8.5, carbs: 22, fat: 1.5, micros: { vitaminA: 1, vitaminC: 1.5, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 35, iron: 2.8, potassium: 320, magnesium: 45, zinc: 1.2, phosphorus: 150, sugar: 2, fiber: 7, salt: 0.02, saturatedFat: 0.2 } };
  }
  if (/rice|oat|pasta|bread|flour|wheat|quinoa|couscous|cereal|noodle|barley|cornmeal|polenta/.test(name)) {
    return { kcal: 150, protein: 5, carbs: 29, fat: 1.5, micros: { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 20, iron: 1.5, potassium: 100, magnesium: 40, zinc: 1, phosphorus: 100, sugar: 1.5, fiber: 3, salt: 0.2, saturatedFat: 0.2 } };
  }
  if (/almond|walnut|peanut|nut|seed|chia|flax|sesame|hazelnut|pistachio|cashew/.test(name)) {
    return { kcal: 570, protein: 19, carbs: 22, fat: 49, micros: { vitaminA: 1, vitaminC: 0, vitaminD: 0, vitaminE: 8, vitaminB12: 0, calcium: 140, iron: 3, potassium: 550, magnesium: 180, zinc: 2.5, phosphorus: 350, sugar: 4, fiber: 8, salt: 0.02, saturatedFat: 5 } };
  }
  if (/herb|parsley|cilantro|basil|oregano|thyme|spice|cumin|paprika|cinnamon/.test(name)) {
    return { kcal: 250, protein: 10, carbs: 50, fat: 5, micros: { vitaminA: 100, vitaminC: 5, vitaminD: 0, vitaminE: 2, vitaminB12: 0, calcium: 200, iron: 8, potassium: 700, magnesium: 80, zinc: 1.5, phosphorus: 100, sugar: 2, fiber: 20, salt: 0.1, saturatedFat: 1 } };
  }
  return null;
}
function amountToGrams(measure: string, ingredient: string): number | null {
  const text = measure.toLowerCase().trim();
  if (!text || /to taste|as needed|pinch|optional|for garnish/.test(text)) return null;
  const match = text.match(/(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)/);
  if (!match) return null;
  const raw = match[1].trim();
  const value = raw.includes(' ') ? Number(raw.split(' ')[0]) + Number(raw.split(' ')[1].split('/')[0]) / Number(raw.split(' ')[1].split('/')[1]) : raw.includes('/') ? Number(raw.split('/')[0]) / Number(raw.split('/')[1]) : Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = text.replace(match[0], '').trim();
  if (/\b(kg|kilogram)/.test(unit)) return value * 1000;
  if (/\b(g|gram|grams)\b/.test(unit)) return value;
  if (/\b(oz|ounce|ounces)\b/.test(unit)) return value * 28.35;
  if (/\b(lb|pound|pounds)\b/.test(unit)) return value * 453.6;
  if (/\b(cup|cups)\b/.test(unit)) return value * (/oil|milk|water|stock/.test(ingredient) ? 240 : /flour|sugar/.test(ingredient) ? 125 : 150);
  if (/\b(tbsp|tablespoon|tablespoons)\b/.test(unit)) return value * (/oil|sauce/.test(ingredient) ? 14 : 15);
  if (/\b(tsp|teaspoon|teaspoons)\b/.test(unit)) return value * 5;
  if (/\b(clove|cloves)\b/.test(unit)) return value * 3;
  if (/\b(slice|slices)\b/.test(unit)) return value * 30;
  if (/\b(can|cans|tin|tins)\b/.test(unit)) return value * 400;
  if (/\b(ml|milliliter|milliliters)\b/.test(unit)) return value;
  if (/\b(l|liter|liters)\b/.test(unit)) return value * 1000;
  if (/\b(piece|pieces|whole)\b/.test(unit)) return value * (/egg/.test(ingredient) ? 50 : /onion|apple|potato|tomato/.test(ingredient) ? 150 : 100);
  if (!unit) return value * (/egg/.test(ingredient) ? 50 : /clove/.test(ingredient) ? 3 : /onion|apple|potato|tomato/.test(ingredient) ? 150 : 100);
  if (/\b(bunch)\b/.test(unit)) return value * 180;
  return null;
}
function estimateImportedRecipe(ingredientLines: string[], servings: number) {
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0, grams: 0 };
  const micros: RecipeMicros = {};
  let matched = 0;
  let unknown = 0;
  for (const line of ingredientLines) {
    const parsed = line.trim().match(/^((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(?:\s*(?:cups?|tbsp|tablespoons?|tsp|teaspoons?|g|grams?|kg|oz|ounces?|lb|pounds?|cloves?|slices?|cans?|tins?|ml|l|pieces?|whole|bunch))?\s+)?(.+)$/i);
    const ingredient = parsed?.[2]?.trim() || line.trim();
    const profile = profileForIngredient(ingredient);
    if (!profile) { unknown += 1; continue; }
    const measure = parsed?.[1]?.trim() || '';
    const grams = amountToGrams(measure, ingredient);
    const weight = grams ?? (measure ? null : (profile.each || 50));
    if (weight === null) { unknown += 1; continue; }
    matched += 1;
    totals.grams += weight;
    totals.calories += profile.kcal * weight / 100;
    totals.protein += profile.protein * weight / 100;
    totals.carbs += profile.carbs * weight / 100;
    totals.fat += profile.fat * weight / 100;
    for (const [key, value] of Object.entries(profile.micros)) {
      if (typeof value === 'number') micros[key as keyof RecipeMicros] = (micros[key as keyof RecipeMicros] || 0) + value * weight / 100;
    }
  }
  const divisor = Math.max(1, servings || 1);
  for (const key of Object.keys(micros) as (keyof RecipeMicros)[]) micros[key] = Number((micros[key]! / divisor).toFixed(2));
  return {
    calories: Math.round(totals.calories / divisor),
    protein: Number((totals.protein / divisor).toFixed(1)),
    carbs: Number((totals.carbs / divisor).toFixed(1)),
    fat: Number((totals.fat / divisor).toFixed(1)),
    micros,
    servingGrams: totals.grams / divisor,
    matched,
    unknown,
  };
}

function toRecipe(meal: MealDbMeal): CommunityRecipe | null {
  const id = meal.idMeal?.trim();
  const name = meal.strMeal?.trim();
  const image = meal.strMealThumb?.trim();
  const instructions = meal.strInstructions?.trim();
  if (!id || !name || !image || !instructions) return null;

  const ingredientLines = Array.from({ length: 20 }, (_, index) => {
    const number = index + 1;
    const ingredient = meal[`strIngredient${number}`]?.trim();
    if (!ingredient) return '';
    const measure = meal[`strMeasure${number}`]?.trim();
    return measure ? `${measure} ${ingredient}` : ingredient;
  }).filter(Boolean);
  const ingredients = ingredientLines.join(', ');
  if (!ingredients) return null;

  const servings = Number(meal.strServings) || 2;
  const estimate = estimateImportedRecipe(ingredientLines, servings);
  const nutritionAvailable = estimate.matched > 0;
  return {
    id: `mealdb-${id}`,
    name,
    ingredients,
    ingredientLines,
    instructions: instructions.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n'),
    calories: estimate.calories,
    protein: estimate.protein,
    carbs: estimate.carbs,
    fat: estimate.fat,
    micros: estimate.micros,
    servingGrams: estimate.servingGrams || undefined,
    nutritionEstimate: nutritionAvailable,
    nutritionAvailable,
    nutritionNote: nutritionAvailable
      ? `Estimación automática por ingredientes: ${estimate.matched} identificados y ${estimate.unknown} sin perfil. Las medidas no convertibles se estiman a 100 g; revisa cantidades y raciones.`
      : 'Sin ingredientes con perfil nutricional reconocible; no se ha inventado un valor nutricional.',
    author: 'THEMEALDB',
    image,
    sourceUrl: meal.strSource?.trim() || undefined,
    servings,
    mealSlot: mealSlotFor(meal),
  };
}

function interleaveLetters(buckets: CommunityRecipe[][]): CommunityRecipe[] {
  const recipes: CommunityRecipe[] = [];
  const seenIds = new Set<string>();
  const seenImages = new Set<string>();
  const maxLength = Math.max(0, ...buckets.map((bucket) => bucket.length));

  for (let index = 0; index < maxLength && recipes.length < targetImportedRecipes; index += 1) {
    for (const bucket of buckets) {
      const recipe = bucket[index];
      const image = recipe?.image || '';
      if (!recipe || !image || seenIds.has(recipe.id) || seenImages.has(image)) continue;
      seenIds.add(recipe.id);
      seenImages.add(image);
      recipes.push(recipe);
      if (recipes.length === targetImportedRecipes) break;
    }
  }
  return recipes;
}

export async function fetchMealDbCatalogue(): Promise<CommunityRecipe[]> {
  const buckets: CommunityRecipe[][] = [];
  for (let start = 0; start < alphabet.length; start += 5) {
    const letters = alphabet.slice(start, start + 5);
    const groups = await Promise.all(letters.map(async (letter) => {
      try {
        const response = await fetch(`${apiBase}${letter}`);
        if (!response.ok) return [];
        const data = await response.json() as MealDbResponse;
        return (data.meals || []).map(toRecipe).filter((recipe): recipe is CommunityRecipe => Boolean(recipe));
      } catch {
        return [];
      }
    }));
    buckets.push(...groups);
  }
  return interleaveLetters(buckets);
}
