import type { CommunityRecipe, MealSlot } from './socialRecipes';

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

  return {
    id: `mealdb-${id}`,
    name,
    ingredients,
    ingredientLines,
    instructions: instructions.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n'),
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    author: 'THEMEALDB',
    image,
    nutritionAvailable: false,
    sourceUrl: meal.strSource?.trim() || undefined,
    servings: Number(meal.strServings) || undefined,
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
