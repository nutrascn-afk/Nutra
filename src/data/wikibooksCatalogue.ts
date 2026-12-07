import type { CommunityRecipe, MealSlot } from './socialRecipes';

const apiBase = 'https://en.wikibooks.org/w/api.php';
const targetRecipes = 500;
const batchSize = 100;

type WikiPage = {
  pageid?: number;
  title?: string;
  fullurl?: string;
  extract?: string;
  thumbnail?: { source?: string };
  pageimage?: string;
};

type WikiResponse = {
  continue?: { gcmcontinue?: string };
  query?: { pages?: WikiPage[] };
};

function inferMealSlot(title: string, extract: string): MealSlot {
  const text = `${title} ${extract.slice(0, 500)}`.toLowerCase();
  if (/breakfast|pancake|waffle|omelet|omelette|cereal|porridge/.test(text)) return 'Desayuno';
  if (/snack|appetizer|starter|dip|salsa/.test(text)) return 'Almuerzo';
  if (/dessert|cake|cookie|pudding|ice cream|sweet/.test(text)) return 'Merienda';
  if (/soup|salad|sandwich|lunch/.test(text)) return 'Comida';
  return 'Cena';
}

function section(text: string, starts: string[], ends: string[]): string {
  const startExpression = new RegExp(`(?:^|\\n)\\s*(?:${starts.join('|')})\\s*:?\\s*\\n`, 'i');
  const start = text.search(startExpression);
  if (start < 0) return '';
  const contentStart = start + text.slice(start).match(startExpression)![0].length;
  const remainder = text.slice(contentStart);
  const endExpression = new RegExp(`(?:^|\\n)\\s*(?:${ends.join('|')})\\s*:?\\s*\\n`, 'i');
  const end = remainder.search(endExpression);
  return (end < 0 ? remainder : remainder.slice(0, end)).trim();
}

function toRecipe(page: WikiPage): CommunityRecipe | null {
  const title = page.title?.replace(/^Cookbook:\s*/, '').trim();
  const extract = page.extract?.replace(/\r/g, '').trim() || '';
  const image = page.thumbnail?.source;
  if (!page.pageid || !title || !extract || !image) return null;

  const ingredients = section(extract, ['Ingredients', 'Ingredient list'], ['Directions', 'Instructions', 'Method', 'Preparation', 'Steps']);
  const instructions = section(extract, ['Directions', 'Instructions', 'Method', 'Preparation', 'Steps'], ['See also', 'References', 'External links', 'Categories']);
  const clean = (value: string) => value.split('\n').map((line) => line.replace(/^\s*[•*#]+\s*/, '').trim()).filter(Boolean).join('\n');
  const cleanIngredients = clean(ingredients);
  const cleanInstructions = clean(instructions);
  if (!cleanIngredients || !cleanInstructions) return null;
  const servings = extract.match(/(?:serves?|servings?|yield|makes)\s*[:x-]?\s*(\d{1,2})/i)?.[1];

  return {
    id: `wikibooks-${page.pageid}`,
    name: title,
    ingredients: cleanIngredients,
    ingredientLines: cleanIngredients.split('\n').map((line) => line.trim()).filter(Boolean),
    instructions: cleanInstructions,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    author: 'Wikibooks',
    image,
    nutritionAvailable: false,
    sourceUrl: page.fullurl || `https://en.wikibooks.org/wiki/${encodeURIComponent(page.title || '')}`,
    imageCreditUrl: `https://en.wikibooks.org/wiki/File:${encodeURIComponent(page.pageimage || '')}`,
    imageFileName: page.pageimage,
    contentLicense: 'CC BY-SA 4.0',
    servings: servings ? Number(servings) : undefined,
    mealSlot: inferMealSlot(title, extract),
  };
}

export async function fetchWikibooksCatalogue(excludeNames: string[] = []): Promise<CommunityRecipe[]> {
  const recipes: CommunityRecipe[] = [];
  const seenImages = new Set<string>();
  const normalizeName = (value: string) => value.toLocaleLowerCase('en').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const seenNames = new Set(excludeNames.map(normalizeName));
  let continuation = '';

  for (let page = 0; page < 12 && recipes.length < targetRecipes; page += 1) {
    const params = new URLSearchParams({
      action: 'query', generator: 'categorymembers', gcmtitle: 'Category:Recipes with images',
      gcmtype: 'page', gcmlimit: String(batchSize), prop: 'extracts|pageimages|info',
      explaintext: '1', inprop: 'url', piprop: 'thumbnail|name', pithumbsize: '640',
      format: 'json', formatversion: '2', origin: '*',
    });
    if (continuation) params.set('gcmcontinue', continuation);

    try {
      const response = await fetch(`${apiBase}?${params.toString()}`);
      if (!response.ok) break;
      const data = await response.json() as WikiResponse;
      for (const pageData of data.query?.pages || []) {
        const recipe = toRecipe(pageData);
        const normalizedName = recipe ? normalizeName(recipe.name) : '';
        if (!recipe || seenImages.has(recipe.image || '') || seenNames.has(normalizedName)) continue;
        seenImages.add(recipe.image || '');
        seenNames.add(normalizedName);
        recipes.push(recipe);
        if (recipes.length >= targetRecipes) break;
      }
      continuation = data.continue?.gcmcontinue || '';
      if (!continuation) break;
    } catch {
      break;
    }
  }

  return recipes;
}
