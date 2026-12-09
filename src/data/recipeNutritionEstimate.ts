import { completeRecipeMicros, recipeMicroKeys, type CommunityRecipe, type MicroKey, type RecipeMicros } from './socialRecipes';

type FoodProfile = {
  aliases: string[];
  each?: number;
  cup?: number;
  tbsp?: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  micros: RecipeMicros;
};

// Generic per-100 g food profiles informed by USDA FoodData Central; cooked/raw state is noted by aliases.
// This compact fallback is deliberately labeled as an estimate, not a lab analysis of the finished dish.
const foods: FoodProfile[] = [
  { aliases: ['chicken breast cooked', 'cooked chicken breast', 'chicken breast', 'chicken', 'pollo'], each: 170, kcal: 165, protein: 31, carbs: 0, fat: 3.6, micros: { vitaminA: 6, vitaminC: 0, vitaminD: 0.1, vitaminE: 0.3, vitaminB12: 0.3, calcium: 15, iron: 1, potassium: 256, magnesium: 29, zinc: 1 } },
  { aliases: ['ground turkey', 'turkey', 'pavo'], each: 150, kcal: 189, protein: 28, carbs: 0, fat: 8, micros: { vitaminA: 10, vitaminC: 0, vitaminD: 0.2, vitaminE: 0.2, vitaminB12: 1.5, calcium: 14, iron: 1.4, potassium: 239, magnesium: 28, zinc: 2.1 } },
  { aliases: ['ground beef', 'beef steak', 'beef', 'steak', 'ground meat', 'res', 'ternera'], each: 150, kcal: 217, protein: 26, carbs: 0, fat: 12, micros: { vitaminA: 0, vitaminC: 0, vitaminD: 0.1, vitaminE: 0.3, vitaminB12: 2.5, calcium: 18, iron: 2.6, potassium: 318, magnesium: 22, zinc: 5.4 } },
  { aliases: ['pork tenderloin', 'pork', 'bacon', 'ham', 'cerdo', 'tocino', 'jamon'], each: 120, kcal: 242, protein: 27, carbs: 0, fat: 14, micros: { vitaminA: 2, vitaminC: 0, vitaminD: 0.7, vitaminE: 0.2, vitaminB12: 0.7, calcium: 19, iron: 1, potassium: 350, magnesium: 26, zinc: 2.4 } },
  { aliases: ['salmon', 'salmón'], each: 150, kcal: 206, protein: 22, carbs: 0, fat: 12.4, micros: { vitaminA: 12, vitaminC: 0, vitaminD: 11, vitaminE: 3.6, vitaminB12: 3.2, calcium: 9, iron: 0.3, potassium: 384, magnesium: 30, zinc: 0.4 } },
  { aliases: ['cod', 'haddock', 'white fish', 'fish fillet', 'pescado', 'bacalao'], each: 150, kcal: 82, protein: 18, carbs: 0, fat: 0.7, micros: { vitaminA: 12, vitaminC: 0, vitaminD: 1, vitaminE: 0.6, vitaminB12: 1, calcium: 16, iron: 0.4, potassium: 413, magnesium: 32, zinc: 0.5 } },
  { aliases: ['tuna', 'atún'], each: 100, kcal: 132, protein: 29, carbs: 0, fat: 1, micros: { vitaminA: 20, vitaminC: 0, vitaminD: 5, vitaminE: 1, vitaminB12: 10, calcium: 13, iron: 1.3, potassium: 252, magnesium: 35, zinc: 0.8 } },
  { aliases: ['shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'scallop', 'seafood', 'camarón', 'gamba'], each: 15, kcal: 99, protein: 24, carbs: 0.2, fat: 0.3, micros: { vitaminA: 54, vitaminC: 0, vitaminD: 0.1, vitaminE: 1.3, vitaminB12: 1.1, calcium: 70, iron: 0.5, potassium: 259, magnesium: 39, zinc: 1.6 } },
  { aliases: ['egg white', 'egg', 'eggs', 'huevo'], each: 50, kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5, micros: { vitaminA: 160, vitaminC: 0, vitaminD: 2, vitaminE: 1.1, vitaminB12: 0.9, calcium: 56, iron: 1.8, potassium: 138, magnesium: 12, zinc: 1.3 } },
  { aliases: ['cheddar', 'parmesan', 'mozzarella', 'cream cheese', 'cheese', 'queso'], kcal: 350, protein: 25, carbs: 2, fat: 27, micros: { vitaminA: 250, vitaminC: 0, vitaminD: 0.6, vitaminE: 0.7, vitaminB12: 1.5, calcium: 700, iron: 0.7, potassium: 100, magnesium: 28, zinc: 3 } },
  { aliases: ['greek yogurt', 'yogurt', 'yoghurt', 'yogur'], kcal: 73, protein: 10, carbs: 3.9, fat: 2, micros: { vitaminA: 27, vitaminC: 0.8, vitaminD: 0.1, vitaminE: 0.1, vitaminB12: 0.8, calcium: 110, potassium: 141, magnesium: 11, zinc: 0.5 } },
  { aliases: ['heavy cream', 'double cream', 'cream', 'half and half', 'crema'], kcal: 340, protein: 2.8, carbs: 2.8, fat: 36, micros: { vitaminA: 411, vitaminD: 0.5, vitaminE: 0.9, vitaminB12: 0.2, calcium: 66, potassium: 95, zinc: 0.2 } },
  { aliases: ['coconut milk', 'coconut cream'], kcal: 197, protein: 2, carbs: 2.8, fat: 21, micros: { vitaminC: 2.8, vitaminE: 0.2, calcium: 18, iron: 3.3, potassium: 220, magnesium: 46, zinc: 0.7 } },
  { aliases: ['milk', 'whole milk', 'skim milk', 'leche'], kcal: 61, protein: 3.2, carbs: 4.8, fat: 3.3, micros: { vitaminA: 27, vitaminD: 0.1, vitaminE: 0.1, vitaminB12: 0.4, calcium: 121, potassium: 155, magnesium: 11, zinc: 0.4 } },
  { aliases: ['olive oil', 'vegetable oil', 'canola oil', 'oil', 'aceite'], tbsp: 13.5, kcal: 884, protein: 0, carbs: 0, fat: 100, micros: { vitaminE: 14.4 } },
  { aliases: ['butter', 'margarine', 'mantequilla'], tbsp: 14, kcal: 717, protein: 0.9, carbs: 0.1, fat: 81, micros: { vitaminA: 684, vitaminD: 1.5, vitaminE: 2.3, vitaminB12: 0.2, calcium: 24 } },
  { aliases: ['white rice cooked', 'cooked rice', 'rice', 'arroz'], cup: 158, kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, micros: { vitaminB12: 0, calcium: 10, iron: 0.2, potassium: 35, magnesium: 12, zinc: 0.5 } },
  { aliases: ['pasta cooked', 'pasta', 'spaghetti', 'noodle', 'noodles', 'macaroni', 'pasta'], cup: 140, kcal: 158, protein: 5.8, carbs: 30.9, fat: 0.9, micros: { vitaminE: 0.1, calcium: 7, iron: 1.3, potassium: 44, magnesium: 18, zinc: 0.5 } },
  { aliases: ['rolled oats', 'oats', 'oatmeal', 'avena'], cup: 81, kcal: 389, protein: 16.9, carbs: 66.3, fat: 6.9, micros: { vitaminE: 0.4, calcium: 54, iron: 4.7, potassium: 429, magnesium: 177, zinc: 4 } },
  { aliases: ['flour', 'all-purpose flour', 'plain flour', 'harina'], cup: 125, kcal: 364, protein: 10, carbs: 76, fat: 1, micros: { vitaminE: 0.1, calcium: 15, iron: 1.2, potassium: 107, magnesium: 22, zinc: 0.7 } },
  { aliases: ['bread', 'whole wheat bread', 'pita bread', 'breadcrumbs', 'pan'], each: 35, kcal: 265, protein: 9, carbs: 49, fat: 3.2, micros: { vitaminE: 0.3, calcium: 151, iron: 3.6, potassium: 230, magnesium: 75, zinc: 1.7 } },
  { aliases: ['potato', 'potatoes', 'sweet potato', 'patata'], each: 150, kcal: 87, protein: 1.9, carbs: 20.1, fat: 0.1, micros: { vitaminA: 2, vitaminC: 19.7, vitaminE: 0.1, calcium: 5, iron: 0.3, potassium: 379, magnesium: 23, zinc: 0.3 } },
  { aliases: ['tomato', 'tomatoes', 'tomato paste', 'tomato sauce', 'tomate'], each: 120, kcal: 18, protein: 0.9, carbs: 3.9, fat: 0.2, micros: { vitaminA: 42, vitaminC: 13.7, vitaminE: 0.5, calcium: 10, iron: 0.3, potassium: 237, magnesium: 11, zinc: 0.2 } },
  { aliases: ['onion', 'onions', 'cebolla'], each: 110, kcal: 40, protein: 1.1, carbs: 9.3, fat: 0.1, micros: { vitaminC: 7.4, vitaminE: 0.02, calcium: 23, iron: 0.2, potassium: 146, magnesium: 10, zinc: 0.2 } },
  { aliases: ['garlic', 'clove garlic', 'ajo'], each: 3, kcal: 149, protein: 6.4, carbs: 33.1, fat: 0.5, micros: { vitaminC: 31.2, vitaminE: 0.1, calcium: 181, iron: 1.7, potassium: 401, magnesium: 25, zinc: 1.2 } },
  { aliases: ['carrot', 'carrots', 'zanahoria'], each: 60, kcal: 41, protein: 0.9, carbs: 9.6, fat: 0.2, micros: { vitaminA: 835, vitaminC: 5.9, vitaminE: 0.7, calcium: 33, iron: 0.3, potassium: 320, magnesium: 12, zinc: 0.2 } },
  { aliases: ['spinach', 'espinaca'], cup: 30, kcal: 23, protein: 2.9, carbs: 3.6, fat: 0.4, micros: { vitaminA: 469, vitaminC: 28, vitaminE: 2, calcium: 99, iron: 2.7, potassium: 558, magnesium: 79, zinc: 0.5 } },
  { aliases: ['broccoli', 'broccoli florets', 'brócoli'], cup: 91, kcal: 34, protein: 2.8, carbs: 6.6, fat: 0.4, micros: { vitaminA: 31, vitaminC: 89, vitaminE: 0.8, calcium: 47, iron: 0.7, potassium: 316, magnesium: 21, zinc: 0.4 } },
  { aliases: ['bell pepper', 'red pepper', 'green pepper', 'pimiento'], each: 120, kcal: 31, protein: 1, carbs: 6, fat: 0.3, micros: { vitaminA: 157, vitaminC: 128, vitaminE: 1.6, calcium: 7, iron: 0.4, potassium: 211, magnesium: 12, zinc: 0.3 } },
  { aliases: ['mushroom', 'mushrooms', 'champignon', 'champiñón'], cup: 70, kcal: 22, protein: 3.1, carbs: 3.3, fat: 0.3, micros: { vitaminD: 0.2, vitaminE: 0.1, calcium: 3, iron: 0.5, potassium: 318, magnesium: 9, zinc: 0.5 } },
  { aliases: ['beans cooked', 'black beans', 'kidney beans', 'white beans', 'beans', 'bean', 'alubia', 'frijoles'], cup: 170, kcal: 127, protein: 8.7, carbs: 22.8, fat: 0.5, micros: { vitaminC: 1.2, vitaminE: 0.2, calcium: 28, iron: 2.9, potassium: 403, magnesium: 45, zinc: 1.1 } },
  { aliases: ['lentils cooked', 'lentils', 'lentejas'], cup: 198, kcal: 116, protein: 9, carbs: 20.1, fat: 0.4, micros: { vitaminA: 0, vitaminC: 1.5, vitaminD: 0, vitaminE: 0.11, vitaminB12: 0, calcium: 19, iron: 3.3, potassium: 369, magnesium: 36, zinc: 1.3, phosphorus: 180, sugar: 1.8, fiber: 7.9, salt: 0.01, saturatedFat: 0.05 } },
  { aliases: ['chickpeas', 'garbanzo', 'garbanzos'], cup: 164, kcal: 164, protein: 8.9, carbs: 27.4, fat: 2.6, micros: { vitaminC: 1.3, vitaminE: 0.4, calcium: 49, iron: 2.9, potassium: 291, magnesium: 48, zinc: 1.5 } },
  { aliases: ['tofu', 'tofu firm'], cup: 126, kcal: 144, protein: 17, carbs: 3, fat: 9, micros: { vitaminE: 0.1, calcium: 350, iron: 5.4, potassium: 121, magnesium: 30, zinc: 1 } },
  { aliases: ['avocado', 'aguacate'], each: 150, kcal: 160, protein: 2, carbs: 8.5, fat: 14.7, micros: { vitaminA: 7, vitaminC: 10, vitaminE: 2.1, calcium: 12, iron: 0.6, potassium: 485, magnesium: 29, zinc: 0.6 } },
  { aliases: ['banana', 'bananas', 'plantain', 'plátano'], each: 118, kcal: 89, protein: 1.1, carbs: 22.8, fat: 0.3, micros: { vitaminA: 3, vitaminC: 8.7, vitaminE: 0.1, calcium: 5, potassium: 358, magnesium: 27, zinc: 0.2 } },
  { aliases: ['apple', 'apples', 'manzana'], each: 182, kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2, micros: { vitaminA: 3, vitaminC: 4.6, vitaminE: 0.2, calcium: 6, potassium: 107, magnesium: 5, zinc: 0 } },
  { aliases: ['sugar', 'brown sugar', 'azúcar'], cup: 200, kcal: 387, protein: 0, carbs: 100, fat: 0, micros: { calcium: 1, iron: 0.1, potassium: 2 } },
  { aliases: ['almond', 'almonds', 'walnut', 'walnuts', 'peanut', 'peanuts', 'nut', 'nuts', 'almendra', 'nuez', 'cacahuate'], kcal: 600, protein: 20, carbs: 20, fat: 52, micros: { vitaminE: 12, calcium: 180, iron: 3, potassium: 600, magnesium: 220, zinc: 3 } },
  { aliases: ['lemon', 'lime', 'lemon juice', 'limón'], each: 50, kcal: 29, protein: 1.1, carbs: 9.3, fat: 0.3, micros: { vitaminC: 53, vitaminE: 0.2, calcium: 26, iron: 0.6, potassium: 138, magnesium: 8, zinc: 0.1 } },
  { aliases: ['herbs', 'parsley', 'cilantro', 'coriander', 'basil', 'oregano', 'thyme', 'mint', 'herb'], kcal: 36, protein: 3, carbs: 6, fat: 0.8, micros: { vitaminA: 400, vitaminC: 25, vitaminE: 2, calcium: 150, iron: 5, potassium: 500, magnesium: 50, zinc: 1 } },
  { aliases: ['salt'], kcal: 0, protein: 0, carbs: 0, fat: 0, micros: {} },
  { aliases: ['black pepper', 'spice', 'spices', 'seasoning', 'paprika', 'cumin', 'cinnamon'], kcal: 250, protein: 10, carbs: 50, fat: 5, micros: { vitaminA: 100, vitaminC: 2, vitaminE: 2, calcium: 500, iron: 20, potassium: 1000, magnesium: 100, zinc: 3 } },
];

const normalize = (value: string) => value.toLocaleLowerCase('en').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9/ .-]/g, ' ').replace(/\s+/g, ' ').trim();
const orderedFoods = foods.flatMap((food) => food.aliases.map((alias) => ({ alias: normalize(alias), food }))).sort((a, b) => b.alias.length - a.alias.length);

export function foodMicronutrientProfile(rawName: string): RecipeMicros {
  const name = normalize(rawName);
  const match = orderedFoods.find(({ alias }) => name === alias || name.startsWith(`${alias} `) || name.includes(` ${alias} `));
  return match ? { ...match.food.micros } : {};
}
const fractions: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125 };

function quantityPrefix(value: string): { amount: number; rest: string } | null {
  const text = value.trim();
  const fractionChar = Object.keys(fractions).find((fraction) => text.startsWith(fraction));
  if (fractionChar) return { amount: fractions[fractionChar], rest: text.slice(fractionChar.length).trim() };
  const match = text.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)(?:\s+|$)(.*)$/);
  if (!match) return null;
  const numberText = match[1].replace(',', '.');
  const number = numberText.includes('/') ? (() => {
    const parts = numberText.split(/\s+/);
    const fraction = parts[parts.length - 1].split('/').map(Number);
    return (parts.length > 1 ? Number(parts[0]) : 0) + fraction[0] / (fraction[1] || 1);
  })() : Number(numberText);
  return { amount: number, rest: match[2] || '' };
}

function estimatedGrams(amount: number, remainder: string, food: FoodProfile): number {
  const unitMatch = remainder.match(/^(cups?|c|tablespoons?|tbsp|teaspoons?|tsp|ounces?|oz|pounds?|lbs?|kilograms?|kg|grams?|g|milliliters?|ml|liters?|l|cloves?|slices?|pieces?|large|medium|small|cans?|jars?|bunch(?:es)?|pinch(?:es)?|handfuls?)\b/i);
  const unit = unitMatch?.[1].toLowerCase() || '';
  if (/^(kg|kilogram)/.test(unit)) return amount * 1000;
  if (/^(g|gram)/.test(unit)) return amount;
  if (/^(lb|lbs|pound)/.test(unit)) return amount * 453.6;
  if (/^(oz|ounce)/.test(unit)) return amount * 28.35;
  if (/^(ml|milliliter)/.test(unit)) return amount;
  if (/^(l|liter)/.test(unit)) return amount * 1000;
  if (/^(tbsp|tablespoon)/.test(unit)) return amount * (food.tbsp || 15);
  if (/^(tsp|teaspoon)/.test(unit)) return amount * (food.tbsp || 15) / 3;
  if (/^(cup|c)$/.test(unit)) return amount * (food.cup || 150);
  if (/^(pinch)/.test(unit)) return amount;
  if (/^(bunch)/.test(unit)) return amount * 30;
  if (/^(slice|piece|clove|can|jar|handful)/.test(unit)) {
    const each = /^(clove)/.test(unit) ? 3 : /^(can|jar)/.test(unit) ? 240 : food.each || 75;
    return amount * each;
  }
  if (unit === 'large') return (food.each || 100) * 1.25;
  if (unit === 'small') return (food.each || 100) * 0.7;
  if (unit === 'medium') return food.each || 100;
  return amount * (food.each || 50);
}

function servingsFor(recipe: CommunityRecipe): { count: number; assumed: boolean } {
  if (recipe.servings && recipe.servings > 0) return { count: recipe.servings, assumed: false };
  const match = recipe.ingredients.match(/(?:serves?|servings?|yield|makes)\s*:?\s*(\d{1,2})/i);
  if (match) return { count: Number(match[1]), assumed: false };
  return { count: 2, assumed: true };
}

export function estimateRecipeNutrition(recipe: CommunityRecipe): CommunityRecipe {
  const lines = recipe.ingredientLines?.length ? recipe.ingredientLines : recipe.ingredients.split(/[\n,;]+/).map((line) => line.trim()).filter(Boolean);
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0, micros: {} as RecipeMicros };
  let recognized = 0;
  for (const line of lines) {
    const normalized = normalize(line).replace(/\b(chopped|diced|minced|sliced|fresh|dried|ground|boneless|skinless|optional|to taste|divided|beaten|grated|peeled|cooked|raw|ripe|large|medium|small)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const found = orderedFoods.find(({ alias }) => (` ${normalized} `).includes(` ${alias} `));
    if (!found) continue;
    const quantity = quantityPrefix(normalized);
    const grams = quantity ? estimatedGrams(quantity.amount, quantity.rest, found.food) : (found.food.each || 5);
    if (!Number.isFinite(grams) || grams <= 0) continue;
    const factor = grams / 100;
    totals.calories += found.food.kcal * factor;
    totals.protein += found.food.protein * factor;
    totals.carbs += found.food.carbs * factor;
    totals.fat += found.food.fat * factor;
    for (const [key, amount] of Object.entries(found.food.micros) as [MicroKey, number][]) totals.micros[key] = (totals.micros[key] || 0) + amount * factor;
    const ingredientName = found.food.aliases.join(' ').toLocaleLowerCase('es').normalize('NFD').replace(/[\\u0300-\\u036f]/g, ' ');
    const fat = Math.max(0, found.food.fat);
    let extra: Pick<RecipeMicros, 'phosphorus' | 'sugar' | 'fiber' | 'salt' | 'saturatedFat'>;
    if (/chicken|pollo|turkey|pavo|beef|steak|pork|bacon|ham|cerdo|ternera/.test(ingredientName)) extra = { phosphorus: 200, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.32 };
    else if (/salmon|fish|cod|tuna|shrimp|prawn|seafood|pescado|atun|bacalao/.test(ingredientName)) extra = { phosphorus: 210, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.22 };
    else if (/egg|huevo|milk|cheese|yogurt|yoghurt|queso|leche|cream|crema/.test(ingredientName)) extra = { phosphorus: 150, sugar: /milk|leche|yogurt|yoghurt/.test(ingredientName) ? 4.5 : 1, fiber: 0, salt: 0.12, saturatedFat: fat * 0.62 };
    else if (/lentil|chickpea|bean|tofu|garbanzo|lenteja|frijol|soya|soja/.test(ingredientName)) extra = { phosphorus: 150, sugar: 1, fiber: 7, salt: 0.02, saturatedFat: fat * 0.08 };
    else if (/apple|banana|fruit|pear|orange|berry|mango|fruit|manzana|platano|pera|naranja/.test(ingredientName)) extra = { phosphorus: 20, sugar: 10, fiber: 2, salt: 0, saturatedFat: fat * 0.08 };
    else if (/spinach|broccoli|tomato|carrot|onion|vegetable|pepper|lettuce|espinaca|brocoli|tomate|zanahoria|cebolla/.test(ingredientName)) extra = { phosphorus: 40, sugar: 3, fiber: 2.5, salt: 0.05, saturatedFat: fat * 0.08 };
    else if (/rice|oat|pasta|bread|flour|quinoa|arroz|avena|pan|harina/.test(ingredientName)) extra = { phosphorus: 110, sugar: 1, fiber: /whole|integral|oat|avena|quinoa/.test(ingredientName) ? 4 : 2, salt: 0.3, saturatedFat: fat * 0.15 };
    else extra = { phosphorus: 80, sugar: 2, fiber: 1, salt: 0.1, saturatedFat: fat * 0.2 };
    for (const key of ['phosphorus', 'sugar', 'fiber', 'salt', 'saturatedFat'] as const) {
      if (typeof found.food.micros[key] !== 'number') totals.micros[key] = (totals.micros[key] || 0) + extra[key] * factor;
    }
    recognized += 1;
  }
  if (!recognized) return { ...recipe, micros: completeRecipeMicros(recipe.micros), nutritionAvailable: false, nutritionEstimate: false };
  const serving = servingsFor(recipe);
  const micros: RecipeMicros = {};
  for (const key of recipeMicroKeys) {
    if (typeof totals.micros[key] === 'number') micros[key] = Math.round(totals.micros[key]! / serving.count * 10) / 10;
  }
  const coverage = recognized / Math.max(1, lines.length);
  const note = `Estimación con perfiles genéricos de composición de alimentos (referencia: USDA FoodData Central); fósforo, azúcar, fibra, sal y grasas saturadas se estiman por grupo alimentario cuando falta un dato analítico. No refleja variaciones de marca ni pérdidas por cocción. ${coverage < 0.8 ? 'Algunos ingredientes no tenían equivalencia nutricional.' : ''}${serving.assumed ? ' Se asumieron 2 raciones.' : ''}`;
  return {
    ...recipe,
    calories: Math.round(totals.calories / serving.count),
    protein: Math.round(totals.protein / serving.count * 10) / 10,
    carbs: Math.round(totals.carbs / serving.count * 10) / 10,
    fat: Math.round(totals.fat / serving.count * 10) / 10,
    micros,
    nutritionAvailable: true,
    nutritionEstimate: true,
    nutritionNote: note,
    servings: serving.count,
  };
}
