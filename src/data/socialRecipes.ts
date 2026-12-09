export type MicroKey = 'vitaminA' | 'vitaminC' | 'vitaminD' | 'vitaminE' | 'vitaminB12' | 'calcium' | 'iron' | 'potassium' | 'magnesium' | 'zinc' | 'phosphorus' | 'sugar' | 'fiber' | 'salt' | 'saturatedFat';
export type RecipeMicros = Partial<Record<MicroKey, number>>;
export const recipeMicroKeys: MicroKey[] = ['vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminB12', 'calcium', 'iron', 'potassium', 'magnesium', 'zinc', 'phosphorus', 'sugar', 'fiber', 'salt', 'saturatedFat'];
export function completeRecipeMicros(values: RecipeMicros = {}): RecipeMicros {
  // Un nutriente sin dato debe permanecer ausente; cero solo significa que el perfil indica 0.
  return Object.fromEntries(recipeMicroKeys.flatMap((key) => Number.isFinite(values[key]) ? [[key, values[key]]] : [])) as RecipeMicros;
}
export type MealSlot = 'Desayuno' | 'Almuerzo' | 'Comida' | 'Merienda' | 'Cena';
export const mealSlots: MealSlot[] = ['Desayuno', 'Almuerzo', 'Comida', 'Merienda', 'Cena'];
export type DailyMacroGoals = { calories: number; protein: number; carbs: number; fat: number };
export type DietaryPattern = 'omnivore' | 'flexitarian' | 'pescatarian' | 'vegetarian' | 'lactoVegetarian' | 'ovoVegetarian' | 'vegan' | 'carnivore';
export const dietaryPatterns: { value: DietaryPattern; label: string; detail: string }[] = [
  { value: 'omnivore', label: 'Omnívora', detail: 'Incluye alimentos vegetales y animales.' },
  { value: 'flexitarian', label: 'Flexitariana', detail: 'Prioriza vegetales y puede incluir carne o pescado.' },
  { value: 'pescatarian', label: 'Pescetariana', detail: 'Incluye pescado y marisco; evita carne y aves.' },
  { value: 'vegetarian', label: 'Vegetariana', detail: 'Incluye huevos y lácteos; evita carne y pescado.' },
  { value: 'lactoVegetarian', label: 'Lactovegetariana', detail: 'Incluye lácteos; evita carne, pescado y huevos.' },
  { value: 'ovoVegetarian', label: 'Ovovegetariana', detail: 'Incluye huevos; evita carne, pescado y lácteos.' },
  { value: 'vegan', label: 'Vegana', detail: 'Excluye alimentos de origen animal.' },
  { value: 'carnivore', label: 'Carnívora', detail: 'Se basa en alimentos de origen animal.' },
];
export type RecipeComment = { id: string; author: string; text: string; createdAt: string };
export type CommunityRecipe = { id: string; name: string; ingredients: string; ingredientLines?: string[]; instructions: string; calories: number; protein: number; carbs: number; fat: number; author: string; image?: string; imageCreditUrl?: string; imageFileName?: string; contentLicense?: string; micros?: RecipeMicros; mine?: boolean; private?: boolean; commentsEnabled?: boolean; likes?: string[]; likeCount?: number; comments?: RecipeComment[]; ingredientParts?: { name: string; grams: number }[]; mealSlot?: MealSlot; servingGrams?: number; servings?: number; nutritionAvailable?: boolean; nutritionEstimate?: boolean; nutritionNote?: string; sourceUrl?: string };
export const recipeAllergenGroups: { label: string; pattern: RegExp }[] = [
  { label: 'Cereales con gluten', pattern: /\b(trigo|harina|pan|pasta|avena|cebada|centeno|espelta|gluten|wheat|barley|rye)\b/ },
  { label: 'Crustáceos', pattern: /\b(camar[oó]n|gamba|langostino|cangrejo|langosta|crust[aá]ceo|shrimp|prawn|crab|lobster)\b/ },
  { label: 'Huevo', pattern: /\b(huevo|huevos|egg|eggs|mayonesa|mayonnaise)\b/ },
  { label: 'Pescado', pattern: /\b(pescado|salm[oó]n|at[uú]n|merluza|bacalao|sardina|trucha|anchoa|fish|salmon|tuna|cod)\b/ },
  { label: 'Cacahuate', pattern: /\b(cacahuate|cacahuete|man[ií]|peanut)\b/ },
  { label: 'Soja', pattern: /\b(soja|soya|tofu|edamame|miso|soy)\b/ },
  { label: 'Leche y lácteos', pattern: /\b(leche|queso|mantequilla|yogur|yogurt|nata|crema|reques[oó]n|ricotta|case[ií]na|lactosa|milk|cheese|butter|cream)\b/ },
  { label: 'Frutos de cáscara', pattern: /\b(almendra|nuez|nueces|avellana|pistacho|anacardo|pacana|macadamia|almond|walnut|hazelnut|pistachio|cashew)\b/ },
  { label: 'Apio', pattern: /\b(apio|celery)\b/ },
  { label: 'Mostaza', pattern: /\b(mostaza|mustard)\b/ },
  { label: 'Sésamo', pattern: /\b(s[eé]samo|ajonjol[ií]|tahini|sesame)\b/ },
  { label: 'Dióxido de azufre y sulfitos', pattern: /\b(sulfito|sulfitos|sulfite|sulfites)\b/ },
  { label: 'Altramuces', pattern: /\b(altramuz|altramuces|lupino|lupin)\b/ },
  { label: 'Moluscos', pattern: /\b(mejill[oó]n|almeja|ostra|pulpo|calamar|molusco|mussel|clam|oyster|squid|octopus)\b/ },
];
export function detectPotentialRecipeAllergens(ingredients: string) {
  const normalized = ingredients.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(leche|bebida) de (coco|almendra|soja|soya|avena|arroz)\b/g, '$2');
  return recipeAllergenGroups.filter(({ pattern }) => pattern.test(normalized)).map(({ label }) => label);
}
type Ingredient = { name: string; amount: number; kcal: number; protein: number; carbs: number; fat: number; micros?: RecipeMicros };
const item = (name: string, amount: number, kcal: number, protein: number, carbs: number, fat: number, micros: RecipeMicros = {}): Ingredient => ({ name, amount, kcal, protein, carbs, fat, micros });
const bases = [
  item('arroz integral cocido', 150, 123, 2.7, 25.6, 1, { iron: 0.2, magnesium: 44, zinc: 1.1 }),
  item('quinoa cocida', 150, 120, 4.4, 21.3, 1.9, { iron: 1.5, potassium: 172, magnesium: 64, zinc: 1.1 }),
  item('cuscús cocido', 150, 112, 3.8, 23.2, 0.2, { vitaminB12: 0, iron: 0.4, potassium: 58, magnesium: 8, zinc: 0.3 }),
  item('pasta integral cocida', 150, 149, 5.8, 30.1, 1.7, { vitaminE: 0.1, calcium: 15, iron: 1.8, potassium: 96, magnesium: 56, zinc: 1.3 }),
  item('patata asada', 180, 93, 2.5, 21.2, 0.1, { vitaminC: 9.6, calcium: 15, iron: 1.1, potassium: 535, magnesium: 28, zinc: 0.3 }),
  item('tortillas de maíz', 70, 218, 5.7, 44.6, 2.9, { calcium: 81, iron: 1.2, potassium: 114, magnesium: 38, zinc: 1.5 }),
];
const proteins = [
  item('pollo a la plancha', 100, 165, 31, 0, 3.6, { vitaminA: 6, vitaminC: 0, vitaminD: 0.1, vitaminE: 0.3, vitaminB12: 0.3, calcium: 15, iron: 1, potassium: 256, magnesium: 29, zinc: 1 }),
  item('pavo a la plancha', 100, 135, 30, 0, 1.5, { vitaminA: 7, vitaminC: 0, vitaminD: 0.1, vitaminB12: 0.4, calcium: 14, iron: 1.1, potassium: 239, magnesium: 28, zinc: 2.1 }),
  item('huevo cocido', 60, 155, 12.6, 1.1, 10.6, { vitaminA: 149, vitaminD: 2, vitaminE: 1.1, vitaminB12: 1.1, calcium: 50, iron: 1.2, potassium: 126, magnesium: 10, zinc: 1.1 }),
  item('atún al natural', 90, 116, 25.5, 0, 0.8, { vitaminA: 10, vitaminD: 1.7, vitaminE: 0.2, vitaminB12: 9.4, calcium: 11, iron: 1.3, potassium: 237, magnesium: 33, zinc: 0.8 }),
  item('salmón a la plancha', 100, 206, 22, 0, 12.4, { vitaminA: 12, vitaminD: 11, vitaminE: 3.6, vitaminB12: 3.2, calcium: 9, iron: 0.3, potassium: 384, magnesium: 30, zinc: 0.4 }),
  item('tofu dorado', 100, 144, 17, 3, 9, { vitaminC: 0.1, vitaminE: 0.1, calcium: 350, iron: 5.4, potassium: 121, magnesium: 30, zinc: 1 }),
  item('garbanzos cocidos', 100, 164, 8.9, 27.4, 2.6, { vitaminA: 1, vitaminC: 1.3, vitaminD: 0, vitaminE: 0.35, vitaminB12: 0, calcium: 49, iron: 2.9, potassium: 291, magnesium: 48, zinc: 1.5, phosphorus: 168, sugar: 4.8, fiber: 7.6, salt: 0.02, saturatedFat: 0.27 }),
  item('lentejas cocidas', 100, 116, 9, 20.1, 0.4, { vitaminA: 0, vitaminC: 1.5, vitaminD: 0, vitaminE: 0.11, vitaminB12: 0, calcium: 19, iron: 3.3, potassium: 369, magnesium: 36, zinc: 1.3, phosphorus: 180, sugar: 1.8, fiber: 7.9, salt: 0.01, saturatedFat: 0.05 }),
];
const vegetables = [
  item('espinacas frescas', 55, 23, 2.9, 3.6, 0.4, { vitaminA: 469, vitaminC: 28.1, vitaminD: 0, vitaminE: 2.03, vitaminB12: 0, calcium: 99, iron: 2.7, potassium: 558, magnesium: 79, zinc: 0.53, phosphorus: 49, sugar: 0.42, fiber: 2.2, salt: 0.2, saturatedFat: 0.06 }),
  item('tomate maduro', 100, 18, 0.9, 3.9, 0.2, { vitaminA: 42, vitaminC: 13.7, vitaminD: 0, vitaminE: 0.54, vitaminB12: 0, calcium: 10, iron: 0.27, potassium: 237, magnesium: 11, zinc: 0.17, phosphorus: 24, sugar: 2.6, fiber: 1.2, salt: 0.01, saturatedFat: 0.03 }),
  item('pimiento rojo', 70, 31, 1, 6, 0.3, { vitaminA: 157, vitaminC: 128, vitaminE: 1.6, calcium: 7, iron: 0.4, potassium: 211, magnesium: 12, zinc: 0.3 }),
  item('brócoli al vapor', 80, 34, 2.8, 6.6, 0.4, { vitaminA: 31, vitaminC: 64.9, vitaminD: 0, vitaminE: 1.5, vitaminB12: 0, calcium: 40, iron: 0.7, potassium: 293, magnesium: 21, zinc: 0.4, phosphorus: 67, sugar: 1.4, fiber: 3.3, salt: 0.04, saturatedFat: 0.07 }),
  item('zanahoria rallada', 60, 41, 0.9, 9.6, 0.2, { vitaminA: 835, vitaminC: 5.9, vitaminD: 0, vitaminE: 0.66, vitaminB12: 0, calcium: 33, iron: 0.3, potassium: 320, magnesium: 12, zinc: 0.24, phosphorus: 35, sugar: 4.7, fiber: 2.8, salt: 0.17, saturatedFat: 0.03 }),
  item('pepino fresco', 80, 15, 0.7, 3.6, 0.1, { vitaminA: 5, vitaminC: 2.8, calcium: 16, iron: 0.3, potassium: 147, magnesium: 13, zinc: 0.2 }),
  item('maíz dulce', 60, 86, 3.3, 19, 1.4, { vitaminA: 9, vitaminC: 6.8, calcium: 2, iron: 0.5, potassium: 270, magnesium: 37, zinc: 0.5 }),
  item('lechuga crujiente', 50, 15, 1.4, 2.9, 0.2, { vitaminA: 370, vitaminC: 9.2, vitaminE: 0.2, calcium: 36, iron: 0.9, potassium: 194, magnesium: 13, zinc: 0.2 }),
  item('cebolla morada', 40, 40, 1.1, 9.3, 0.1, { vitaminC: 7.4, calcium: 23, iron: 0.2, potassium: 146, magnesium: 10, zinc: 0.2 }),
  item('calabacín a la plancha', 80, 17, 1.2, 3.1, 0.3, { vitaminA: 10, vitaminC: 17.9, vitaminE: 0.1, calcium: 16, iron: 0.4, potassium: 261, magnesium: 18, zinc: 0.3 }),
  item('champiñones salteados', 70, 22, 3.1, 3.3, 0.3, { vitaminD: 0.2, calcium: 3, iron: 0.5, potassium: 318, magnesium: 9, zinc: 0.5 }),
  item('col lombarda', 60, 31, 1.4, 7.4, 0.2, { vitaminA: 56, vitaminC: 57, vitaminE: 0.1, calcium: 45, iron: 0.8, potassium: 243, magnesium: 16, zinc: 0.2 }),
];
const finishes = [
  item('aguacate y lima', 35, 160, 2, 8.5, 14.7, { vitaminA: 7, vitaminC: 10, vitaminE: 2.1, calcium: 12, iron: 0.6, potassium: 485, magnesium: 29, zinc: 0.6 }),
  item('salsa de yogur y limón', 35, 61, 3.5, 4.7, 3.3, { vitaminA: 27, vitaminC: 1, vitaminD: 0.1, vitaminB12: 0.4, calcium: 121, iron: 0.1, potassium: 155, magnesium: 12, zinc: 0.6 }),
  item('tomate y albahaca', 35, 32, 1.5, 6, 0.4, { vitaminA: 45, vitaminC: 12, vitaminE: 0.7, calcium: 17, iron: 0.5, potassium: 260, magnesium: 14, zinc: 0.2 }),
  item('aceite de oliva y limón', 10, 884, 0, 0, 100, { vitaminE: 14.4 }),
  item('salsa suave de tahini', 15, 595, 17, 21, 54, { vitaminE: 0.3, calcium: 426, iron: 8.9, potassium: 414, magnesium: 95, zinc: 4.6 }),
];
const recipeImages: Record<string, string> = {
  'breakfast-oats': 'https://topassiette.com/assets/images/1776458995679-rb75a637.jpg',
  'breakfast-vegan-oats': 'https://savouryflavor.com/assets/images/1759423437424-3d8v38j5.webp',
  'breakfast-eggs': 'https://images.unsplash.com/photo-1683234193414-197f37970905?auto=format&fit=crop&w=1200&q=85',
  'breakfast-yogurt': 'https://media.kaufland.com/images/PPIM/AP_Content_1010/std.lang.all/85/29/Asset_1648529.jpg',
  'breakfast-pancakes': 'https://recipesblob.blob.core.windows.net/assets/dddcfaabd72941438599f22329f21eb2/964x526/bananpandekager-med-hytteost.jpg',
  'breakfast-chia': 'https://smakibabci.com/cdn-cgi/image/fit%3Dcontain%2Cwidth%3D768%2Cquality%3D80%2Cformat%3Dauto/assets/images/1766368391054-toze7zu8.webp',
  'breakfast-carnivore': 'https://media.consillar.com/r/2024/09/cheese-bacon-and-egg-breakfast-scramble-5.webp',
  'brunch-hummus': 'https://itsonly.recipes/images/recipeimages/hummus-and-veggie-bowl.webp',
  'brunch-apple': 'https://snapcalorie-webflow-website.s3.us-east-2.amazonaws.com/media/recipe_pics/yogurt_with_apple_and_almonds.jpg',
  'brunch-smoothie': 'https://shuba.life/static/content/thumbs/385x440/3/f3/fawtzp---c7x8x50px50p-up--515d0b0400cf012b10d6c81a7b2b1f33.jpg',
  'brunch-cottage': 'https://equipenutrition.ca/sites/default/files/recipes/bol_hawaien_de_fromage_cottage_1.jpg',
  'brunch-edamame': 'https://image.cookingschool.jp/resize/600x450/da%3As/of%3Ajpg/cspa/image/upload/recipe/00/00/06/16/65_20250708104929.jpg',
  'brunch-carnivore': 'https://d1w7312wesee68.cloudfront.net/VlIhcJotmp6cWrea_FkUQF_A1egt6f8tpi7qtJvRKNw/resize%3Afit%3A720%3A720/plain/s3%3A/toasttab/menu_service/restaurants/8fb9cfe8-ca02-43e5-8ed0-0cb8394bb29e/MenuItem/417c747e-5941-4c3c-a3a5-036ccc589113.jpg',
  'lunch-salmon': 'https://itsonly.recipes/images/recipeimages/heritage-oven-baked-salmon.webp',
  'lunch-tacos': 'https://images.unsplash.com/photo-1552332386-f8dd00dc2f85?auto=format&fit=crop&w=1200&q=85',
  'lunch-lentils': 'https://itsonly.recipes/images/recipeimages/lentil-%26-spinach-stew.webp',
  'lunch-pasta': 'https://cdn.shopify.com/s/files/1/0258/7682/4122/files/turkey-bolognese_480x480.jpg?v=1692373076',
  'lunch-curry': 'https://cookscoop.com/assets/images/1737645658717-x1jnvrfj.webp',
  'lunch-beef': 'https://images.squarespace-cdn.com/content/v1/6528103e0303dc0ec9ed6b82/aa02a326-5b06-4c28-8038-0948da7efa5b/view%2Bof%2Bsweet%2Bpotato%2Bbowl.jpg?format=1500w',
  'lunch-tofu': 'https://www.tastingtable.com/img/gallery/the-secret-to-better-tofu-stir-fry/l-intro-1733918137.jpg',
  'lunch-shrimp': 'https://img.hellofresh.com/f_auto%2Cfl_lossy%2Ch_640%2Cq_auto%2Cw_1200/hellofresh_s3/image/673b87e9fd3e9058428acb40-03aab3da.jpeg',
  'lunch-carnivore': 'https://chbmkrtsaa.cloudimg.io/_cp_/shutterstock_1597474861-scaled.jpg',
  'snack-toast': 'https://kitchenaid.com.au/cdn/shop/articles/15bc6c058e38453750f01a44d603e9b6_1200x1200.jpg?v=1565774799',
  'snack-hummus': 'https://i0.wp.com/spicyicecream.com.au/wp-content/uploads/2019/07/Beetroot-Hummus-Homemade-Seeded-Crackers-4.jpg?resize=670%2C880&ssl=1',
  'snack-kefir': 'https://www.oetker.cz/assets/recipes/assets/9ea5621d2e93426ead90e2976bf834cf/1272x764/overnight-ovesn-kae-s-kefrem-a-karobem.jpg',
  'snack-eggs': 'https://img.iamcook.ru/2020/upl/recipes/cat/u-9a424d25424e112c42507390cfc53297.JPG',
  'snack-pear': 'https://images.squarespace-cdn.com/content/64f2616ca380351b0c174792/1693707092294-QS37YSIVPV23US934DBR/Peanut%2BButter%2BPear%2BBites.png?content-type=image%2Fpng',
  'snack-carnivore': 'https://4sonrus.com/wp-content/uploads/2016/11/Roast-Beef-Cheddar-Horseradish-Pinwheels--1024x733.jpg',
  'dinner-cod': 'https://res.cloudinary.com/solin-fitness/image/upload/c_scale%2Cw_800%2Cq_auto%2Cf_auto/single-meal-images/ahkivlbt0mzzerow5h2l',
  'dinner-omelet': 'https://s3.us-east-2.amazonaws.com/pfimg1/013/87/20/8720a14a3d30d6d1e70fd87256ef3ef5_1280m.jpg',
  'dinner-chicken': 'https://chantalorganics.co.nz/app/uploads/2024/03/sW1k4cujvICP36UOrgC3uwlbysdfpwlY15eejq0w.jpg',
  'dinner-tofu': 'https://v.cdn.ww.com/media/system/wine/5cd53018e3db6b0018df3562/c3a93685-831b-4443-938a-ece36b62b736/bijle4ofnlku2rexfbje.jpg?enable=upscale&fit=crop&height=800&quality=80&width=800',
  'dinner-shrimp': 'https://www.thepetitparis.ca/cdn/shop/products/58CB442E-241E-4952-A815-5F0FEA4AA462.jpg?v=1659107997',
  'dinner-soup': 'https://itsonly.recipes/images/recipeimages/garden-minestrone-soup.webp',
  'dinner-carnivore': 'https://d1w7312wesee68.cloudfront.net/0cbL-auyu2ALgzeWzCiHvpVvWyOP-1V-Pq3yBMWELc0/resize%3Afit%3A720%3A720/plain/s3%3A/toasttab/menu_service/restaurants/70d8448a-5a3d-4f08-a571-4ae1e84ad495/MenuItem/9d633a45-315e-4ee1-be9b-ac491d1698aa.jpg',
};
const communityAuthors = ['@lucia.verde', '@marco.cocina', '@sara.equilibrio'];
const round1 = (value: number) => Math.round(value * 10) / 10;

export type RecipeIngredientAnalysis = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  micros: RecipeMicros;
  ingredients: { name: string; grams: number; estimated?: boolean }[];
  missingWeights: string[];
  unrecognized: string[];
};

const normalizeIngredientText = (value: string) => value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9. ]/g, ' ').replace(/\s+/g, ' ').trim();
const pluralizeIngredientAlias = (alias: string) => {
  const words = alias.split(' ');
  const lastWord = words[words.length - 1];
  const pluralLastWord = lastWord.endsWith('z') ? `${lastWord.slice(0, -1)}ces` : /[aeiouáéíóú]$/.test(lastWord) ? `${lastWord}s` : `${lastWord}es`;
  return [...words.slice(0, -1), pluralLastWord].join(' ');
};
const nutritionFoods = [...bases, ...proteins, ...vegetables, ...finishes];
const nutritionAliases: [string[], Ingredient][] = [
  [['arroz', 'arroz blanco', 'arroz integral'], item('arroz cocido', 100, 130, 2.7, 28, 0.3, { iron: 0.2, potassium: 35, magnesium: 12, zinc: 0.5 })],
  [['ternera', 'vacuno', 'res', 'bistec', 'carne de res'], item('ternera', 100, 196, 29.1, 0, 8, { vitaminB12: 2.5, iron: 2.6, potassium: 318, magnesium: 22, zinc: 5.4 })],
  [['cerdo', 'puerco', 'chancho', 'carne de cerdo'], item('cerdo', 100, 196, 29, 0, 8, { vitaminB12: 0.7, iron: 1, potassium: 350, magnesium: 26, zinc: 2.4 })],
  [['manzana'], item('manzana', 100, 52, 0.3, 13.8, 0.2, { vitaminA: 3, vitaminC: 4.6, calcium: 6, potassium: 107 })],
  [['platano', 'banana'], item('plátano', 100, 89, 1.1, 22.8, 0.3, { vitaminA: 3, vitaminC: 8.7, calcium: 5, potassium: 358, magnesium: 27 })],
  [['cebolla'], item('cebolla', 100, 40, 1.1, 9.3, 0.1, { vitaminC: 7.4, calcium: 23, potassium: 146 })],
  [['ajo'], item('ajo', 100, 149, 6.4, 33.1, 0.5, { vitaminC: 31, calcium: 181, iron: 1.7, potassium: 401 })],
  [['aceite', 'aceite de oliva'], item('aceite de oliva', 100, 884, 0, 0, 100, { vitaminE: 14.4 })],
  [['limon', 'lima'], item('limón', 100, 29, 1.1, 9.3, 0.3, { vitaminC: 53, calcium: 26, potassium: 138 })],
  [['naranja'], item('naranja', 100, 47, 0.9, 11.8, 0.1, { vitaminC: 53.2, calcium: 40, potassium: 181 })],
  [['atun'], item('atún', 100, 116, 25.5, 0, 0.8, { vitaminD: 1.7, vitaminB12: 9.4, iron: 1.3, potassium: 237 })],
  [['merluza'], item('merluza', 100, 90, 17, 0, 2, { vitaminB12: 1.2, potassium: 270 })],
  [['salmon'], item('salmón', 100, 206, 22, 0, 12.4, { vitaminD: 11, vitaminB12: 3.2, potassium: 384 })],
  [['leche'], item('leche', 100, 61, 3.2, 4.8, 3.3, { vitaminA: 27, vitaminD: 0.1, vitaminB12: 0.4, calcium: 121, potassium: 155 })],
  [['queso'], item('queso', 100, 350, 25, 2, 27, { vitaminA: 250, vitaminB12: 1.5, calcium: 700, zinc: 3 })],
];

const genericNutritionAliases: [string[], Ingredient][] = nutritionFoods.map((food) => {
  const baseName = normalizeIngredientText(food.name).replace(/\b(frescas?|maduro|crujiente|rallada|al vapor|a la plancha|cocido|cocida|asada|asado|dorado|salteados?)\b/g, '').replace(/\s+/g, ' ').trim();
  const firstFoodWord = baseName.split(' ').filter((word) => !['y', 'de', 'con', 'al'].includes(word));
  return [[baseName, firstFoodWord[0]].filter(Boolean), food];
});
const orderedNutritionAliases = [...nutritionAliases, ...genericNutritionAliases]
  .flatMap(([aliases, food]) => aliases.map((alias) => ({ alias: normalizeIngredientText(alias), food })))
  .sort((a, b) => b.alias.length - a.alias.length);

const inferredKitchenIngredients = [
  { aliases: ['sal', 'sal marina'], name: 'Sal' },
  { aliases: ['pimienta', 'pimienta negra'], name: 'Pimienta' },
  { aliases: ['canela'], name: 'Canela' },
  { aliases: ['comino'], name: 'Comino' },
  { aliases: ['paprika', 'pimenton'], name: 'Paprika o pimentón' },
  { aliases: ['chile', 'guindilla'], name: 'Chile' },
  { aliases: ['oregano'], name: 'Orégano' },
  { aliases: ['curry'], name: 'Curry' },
  { aliases: ['tomillo'], name: 'Tomillo' },
  { aliases: ['romero'], name: 'Romero' },
  { aliases: ['perejil'], name: 'Perejil' },
  { aliases: ['cilantro'], name: 'Cilantro' },
  { aliases: ['vainilla'], name: 'Vainilla' },
  { aliases: ['agua'], name: 'Agua' },
  { aliases: ['caldo'], name: 'Caldo' },
];

export function inferRecipeIngredients(name: string, instructions = ''): string[] {
  const normalized = ` ${normalizeIngredientText(`${name} ${instructions}`)} `;
  const found = new Map<string, string>();
  for (const { alias, food } of orderedNutritionAliases) {
    if (alias.length < 3) continue;
    const singularMatch = normalized.includes(` ${alias} `);
    const plural = normalizeIngredientText(pluralizeIngredientAlias(alias));
    if (singularMatch || normalized.includes(` ${plural} `)) found.set(normalizeIngredientText(food.name), food.name);
  }
  for (const { aliases, name: ingredientName } of inferredKitchenIngredients) {
    if (aliases.some((alias) => normalized.includes(` ${normalizeIngredientText(alias)} `))) {
      found.set(normalizeIngredientText(ingredientName), ingredientName);
    }
  }
  return [...found.values()];
}

export function analyzeRecipeIngredients(description: string): RecipeIngredientAnalysis {
  const result: RecipeIngredientAnalysis = { calories: 0, protein: 0, carbs: 0, fat: 0, micros: completeRecipeMicros(), ingredients: [], missingWeights: [], unrecognized: [] };
  const countWords: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
  const pieceWeights: [RegExp, number][] = [
    [/\bhuevo\b/, 60], [/\bcalabacin\b/, 196], [/\btomate\b/, 123], [/\bcebolla\b/, 110],
    [/\bplatano\b|\bbanana\b/, 118], [/\bmanzana\b/, 182], [/\bnaranja\b/, 131], [/\bpepino\b/, 200],
    [/\bzanahoria\b/, 61], [/\bpatata\b|\bpapa\b/, 173], [/\bpimiento\b/, 119], [/\blimon\b|\blima\b/, 58],
    [/\bajo\b/, 3], [/\baguacate\b/, 150], [/\bchampiñon\b/, 18],
  ];
  const chunks = description.split(/[,;\n]+|\b(?:con|y)\b/i).map((part) => part.trim()).filter(Boolean);
  for (const chunk of chunks) {
    const amountMatch = chunk.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?)\b/i);
    const countMatch = !amountMatch ? chunk.match(/^\s*(\d+(?:[.,]\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s*(?:(?:unidades?|uds?\.?|piezas?|pzas?\.?)\s*)?(?:de\s+)?/i) : null;
    const textWithoutAmount = normalizeIngredientText(chunk.replace(/\d+(?:[.,]\d+)?\s*(?:kg|kilos?|g|gr|gramos?)\b/ig, ' ').replace(/^\s*(?:\d+(?:[.,]\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s*(?:(?:unidades?|uds?\.?|piezas?|pzas?\.?)\s*)?(?:de\s+)?/i, ' ').replace(/\b(de|del|la|el|las|los|un|una|unos|unas)\b/g, ' '));
    const match = orderedNutritionAliases.find(({ alias }) => alias && (` ${textWithoutAmount} `).includes(` ${alias} `))
      || orderedNutritionAliases.find(({ alias }) => alias && (` ${textWithoutAmount} `).includes(` ${pluralizeIngredientAlias(alias)} `));
    if (!match) { result.unrecognized.push(chunk); continue; }
    let grams: number;
    let estimated = false;
    if (amountMatch) {
      const value = Number(amountMatch[1].replace(',', '.'));
      const unit = amountMatch[2].toLowerCase();
      grams = unit === 'kg' || unit.startsWith('kilo') ? value * 1000 : value;
    } else {
      const normalizedFoodName = normalizeIngredientText(match.food.name);
      const pieceWeight = pieceWeights.find(([pattern]) => pattern.test(normalizedFoodName))?.[1];
      if (!pieceWeight) { result.missingWeights.push(chunk); continue; }
      const rawCount = countMatch?.[1]?.toLocaleLowerCase('es');
      const count = rawCount ? Number(rawCount.replace(',', '.')) || countWords[rawCount] : 1;
      grams = count * pieceWeight;
      estimated = true;
    }
    if (!Number.isFinite(grams) || grams <= 0) { result.missingWeights.push(chunk); continue; }
    const factor = grams / 100;
    const ingredient = match.food;
    result.ingredients.push({ name: ingredient.name, grams, estimated });
    result.calories += ingredient.kcal * factor;
    result.protein += ingredient.protein * factor;
    result.carbs += ingredient.carbs * factor;
    result.fat += ingredient.fat * factor;
    for (const [key, nutrient] of Object.entries(ingredient.micros || {}) as [MicroKey, number][]) result.micros[key] = (result.micros[key] || 0) + nutrient * factor;
  }
  result.calories = Math.round(result.calories);
  result.protein = round1(result.protein);
  result.carbs = round1(result.carbs);
  result.fat = round1(result.fat);
  for (const key of Object.keys(result.micros) as MicroKey[]) result.micros[key] = round1(result.micros[key] || 0);
  return result;
}

type RecipeSeed = Omit<CommunityRecipe, 'author' | 'image'>;
const recipeSeeds: RecipeSeed[] = [
  { id: 'breakfast-oats', mealSlot: 'Desayuno', name: 'Avena cremosa con plátano y crema de cacahuate', ingredients: 'Avena, leche, plátano, crema de cacahuate y canela.', instructions: 'Cuece la avena con leche a fuego suave. Sirve con plátano en rodajas, crema de cacahuate y canela.', calories: 430, protein: 18, carbs: 62, fat: 13 },
  { id: 'breakfast-vegan-oats', mealSlot: 'Desayuno', name: 'Avena nocturna de soja con frutos rojos', ingredients: 'Avena, bebida de soja, crema de cacahuate, fresas y semillas de chía.', instructions: 'Mezcla la avena con bebida de soja y chía y deja reposar en frío. Añade fresas y crema de cacahuate.', calories: 390, protein: 19, carbs: 54, fat: 13 },
  { id: 'breakfast-eggs', mealSlot: 'Desayuno', name: 'Tostadas de aguacate con huevo y tomate', ingredients: 'Pan integral, aguacate, huevo, tomate y limón.', instructions: 'Tuesta el pan. Añade aguacate machacado con limón y corona con huevo y tomate.', calories: 390, protein: 20, carbs: 38, fat: 18 },
  { id: 'breakfast-yogurt', mealSlot: 'Desayuno', name: 'Yogur griego con frutos rojos, nueces y granola', ingredients: 'Yogur griego, frutos rojos, nueces y granola.', instructions: 'Sirve el yogur en un bol y añade frutos rojos, nueces picadas y granola.', calories: 370, protein: 25, carbs: 42, fat: 12 },
  { id: 'breakfast-pancakes', mealSlot: 'Desayuno', name: 'Tortitas de avena y requesón', ingredients: 'Avena molida, huevo, requesón, plátano y yogur.', instructions: 'Mezcla avena, huevo, requesón y plátano. Cocina tortitas pequeñas en una sartén y acompaña con yogur.', calories: 410, protein: 27, carbs: 47, fat: 12 },
  { id: 'breakfast-chia', mealSlot: 'Desayuno', name: 'Pudín de chía, mango y coco', ingredients: 'Semillas de chía, leche, mango y coco rallado.', instructions: 'Deja reposar la chía con leche en frío hasta que espese. Sirve con mango y coco.', calories: 345, protein: 13, carbs: 43, fat: 15 },
  { id: 'breakfast-carnivore', mealSlot: 'Desayuno', name: 'Huevos revueltos con tocino y queso', ingredients: 'Huevos, tocino, queso cheddar y mantequilla.', instructions: 'Dora el tocino, retira el exceso de grasa y cocina los huevos con mantequilla. Añade cheddar al final.', calories: 470, protein: 32, carbs: 3, fat: 36 },
  { id: 'brunch-hummus', mealSlot: 'Almuerzo', name: 'Pan pita con hummus y verduras crujientes', ingredients: 'Pan pita integral, hummus, pepino, zanahoria y pimiento.', instructions: 'Rellena el pan pita con hummus y verduras cortadas en tiras.', calories: 290, protein: 11, carbs: 43, fat: 8 },
  { id: 'brunch-apple', mealSlot: 'Almuerzo', name: 'Manzana con yogur y almendras', ingredients: 'Manzana, yogur natural alto en proteína y almendras.', instructions: 'Corta la manzana y sírvela con yogur y almendras picadas.', calories: 250, protein: 17, carbs: 31, fat: 7 },
  { id: 'brunch-smoothie', mealSlot: 'Almuerzo', name: 'Licuado de kéfir, fresa y avena', ingredients: 'Kéfir, fresas, avena y plátano.', instructions: 'Licúa el kéfir con fresas, avena y medio plátano hasta que quede cremoso.', calories: 280, protein: 15, carbs: 45, fat: 5 },
  { id: 'brunch-cottage', mealSlot: 'Almuerzo', name: 'Requesón con piña y semillas', ingredients: 'Requesón, piña, semillas de calabaza y miel.', instructions: 'Mezcla el requesón con piña en cubos y termina con semillas y un poco de miel.', calories: 240, protein: 22, carbs: 25, fat: 6 },
  { id: 'brunch-edamame', mealSlot: 'Almuerzo', name: 'Edamame con limón y chile suave', ingredients: 'Edamame, limón, aceite de oliva y chile suave.', instructions: 'Cuece el edamame y alíñalo con limón, unas gotas de aceite y chile suave.', calories: 210, protein: 18, carbs: 18, fat: 8 },
  { id: 'brunch-carnivore', mealSlot: 'Almuerzo', name: 'Rollitos de pavo y queso', ingredients: 'Pavo asado, queso manchego y huevo cocido.', instructions: 'Enrolla el pavo con el queso y acompaña con huevo cocido.', calories: 260, protein: 32, carbs: 2, fat: 14 },
  { id: 'lunch-salmon', mealSlot: 'Comida', name: 'Salmón al horno con patata y espárragos', ingredients: 'Salmón, patata, espárragos, aceite de oliva y limón.', instructions: 'Hornea la patata hasta que esté tierna. Añade el salmón y los espárragos, y termina de hornear con limón.', calories: 620, protein: 39, carbs: 54, fat: 27 },
  { id: 'lunch-tacos', mealSlot: 'Comida', name: 'Tacos de pollo con frijoles y pico de gallo', ingredients: 'Tortillas de maíz, pollo, frijoles, tomate, cebolla y cilantro.', instructions: 'Cocina el pollo con especias. Sirve en tortillas calientes con frijoles y pico de gallo.', calories: 590, protein: 46, carbs: 68, fat: 14 },
  { id: 'lunch-lentils', mealSlot: 'Comida', name: 'Lentejas guisadas con verduras y huevo', ingredients: 'Lentejas, zanahoria, tomate, espinacas, huevo y aceite de oliva.', instructions: 'Cuece las lentejas con tomate y zanahoria. Añade espinacas al final y sirve con huevo cocido.', calories: 560, protein: 31, carbs: 72, fat: 15 },
  { id: 'lunch-pasta', mealSlot: 'Comida', name: 'Pasta integral con boloñesa de pavo', ingredients: 'Pasta integral, pavo molido, tomate, cebolla y parmesano.', instructions: 'Cuece la pasta. Cocina el pavo con cebolla y tomate y sírvelo con parmesano.', calories: 610, protein: 45, carbs: 76, fat: 14 },
  { id: 'lunch-curry', mealSlot: 'Comida', name: 'Curry de garbanzos con arroz basmati', ingredients: 'Garbanzos, arroz basmati, tomate, leche de coco y espinacas.', instructions: 'Cuece el arroz. Cocina los garbanzos con tomate y leche de coco; incorpora espinacas y especias.', calories: 640, protein: 23, carbs: 94, fat: 19 },
  { id: 'lunch-beef', mealSlot: 'Comida', name: 'Bowl de res, camote y aguacate', ingredients: 'Res magra, camote, aguacate, lechuga y salsa de yogur.', instructions: 'Asa el camote y cocina la res a la plancha. Sirve sobre lechuga con aguacate y salsa de yogur.', calories: 650, protein: 42, carbs: 63, fat: 25 },
  { id: 'lunch-tofu', mealSlot: 'Comida', name: 'Quinoa con tofu crujiente y verduras', ingredients: 'Quinoa, tofu, brócoli, pimiento, salsa de soya y ajonjolí.', instructions: 'Cuece la quinoa. Dora el tofu y saltea las verduras; sirve con salsa de soya y ajonjolí.', calories: 570, protein: 30, carbs: 66, fat: 20 },
  { id: 'lunch-shrimp', mealSlot: 'Comida', name: 'Cuscús con camarones, calabacita y limón', ingredients: 'Cuscús, camarones, calabacita, tomate, limón y aceite de oliva.', instructions: 'Hidrata el cuscús. Saltea camarones y calabacita, mezcla con tomate y limón.', calories: 520, protein: 37, carbs: 66, fat: 11 },
  { id: 'lunch-carnivore', mealSlot: 'Comida', name: 'Entrecot con huevos a la plancha', ingredients: 'Entrecot de res, huevos y mantequilla.', instructions: 'Cocina el entrecot al punto que prefieras y acompaña con huevos a la plancha.', calories: 690, protein: 58, carbs: 2, fat: 49 },
  { id: 'snack-toast', mealSlot: 'Merienda', name: 'Tostada de ricotta, pera y miel', ingredients: 'Pan de masa madre, ricotta, pera y miel.', instructions: 'Tuesta el pan y añade ricotta, pera en láminas y un hilo de miel.', calories: 280, protein: 13, carbs: 40, fat: 8 },
  { id: 'snack-hummus', mealSlot: 'Merienda', name: 'Hummus de remolacha con crackers', ingredients: 'Garbanzos, remolacha, tahini, limón y crackers integrales.', instructions: 'Tritura garbanzos con remolacha, tahini y limón. Acompaña con crackers.', calories: 260, protein: 10, carbs: 36, fat: 9 },
  { id: 'snack-kefir', mealSlot: 'Merienda', name: 'Kéfir con cacao, plátano y avena', ingredients: 'Kéfir, plátano, cacao puro y avena.', instructions: 'Mezcla el kéfir con cacao y añade plátano en rodajas y avena.', calories: 300, protein: 16, carbs: 48, fat: 6 },
  { id: 'snack-eggs', mealSlot: 'Merienda', name: 'Huevos rellenos de aguacate', ingredients: 'Huevo, aguacate, yogur natural, limón y paprika.', instructions: 'Cuece los huevos, mezcla las yemas con aguacate y yogur, y rellena las claras.', calories: 230, protein: 14, carbs: 8, fat: 16 },
  { id: 'snack-pear', mealSlot: 'Merienda', name: 'Pera con crema de cacahuate y chocolate', ingredients: 'Pera, crema de cacahuate y chocolate negro.', instructions: 'Corta la pera en gajos y acompaña con crema de cacahuate y chocolate negro picado.', calories: 250, protein: 7, carbs: 34, fat: 12 },
  { id: 'snack-carnivore', mealSlot: 'Merienda', name: 'Rollitos de roast beef y cheddar', ingredients: 'Roast beef, queso cheddar y queso crema.', instructions: 'Unta una pequeña cantidad de queso crema sobre el roast beef, añade cheddar y enrolla.', calories: 230, protein: 23, carbs: 2, fat: 15 },
  { id: 'dinner-cod', mealSlot: 'Cena', name: 'Bacalao con puré de coliflor y judías verdes', ingredients: 'Bacalao, coliflor, judías verdes, aceite de oliva y ajo.', instructions: 'Hornea el bacalao con ajo. Cuece y tritura la coliflor, y acompaña con judías verdes.', calories: 430, protein: 42, carbs: 34, fat: 14 },
  { id: 'dinner-omelet', mealSlot: 'Cena', name: 'Tortilla de champiñones y espinacas', ingredients: 'Huevo, champiñones, espinacas, queso y ensalada.', instructions: 'Saltea champiñones y espinacas, añade huevo batido y queso y cocina hasta cuajar.', calories: 390, protein: 29, carbs: 18, fat: 22 },
  { id: 'dinner-chicken', mealSlot: 'Cena', name: 'Ensalada tibia de pollo, garbanzos y tahini', ingredients: 'Pollo, garbanzos, pepino, tomate, hojas verdes y tahini.', instructions: 'Dora el pollo y calienta los garbanzos. Mezcla con verduras y adereza con tahini y limón.', calories: 510, protein: 45, carbs: 43, fat: 18 },
  { id: 'dinner-tofu', mealSlot: 'Cena', name: 'Salteado de tofu con soba y verduras', ingredients: 'Tofu, fideos soba, brócoli, zanahoria y salsa de soya.', instructions: 'Cuece los fideos. Dora el tofu y saltea las verduras; mezcla todo con salsa de soya.', calories: 480, protein: 28, carbs: 57, fat: 16 },
  { id: 'dinner-shrimp', mealSlot: 'Cena', name: 'Camarones al ajo con polenta y calabacita', ingredients: 'Camarones, polenta, calabacita, ajo y aceite de oliva.', instructions: 'Prepara la polenta. Saltea camarones con ajo y calabacita y sirve encima.', calories: 460, protein: 34, carbs: 51, fat: 13 },
  { id: 'dinner-soup', mealSlot: 'Cena', name: 'Sopa minestrone con alubias', ingredients: 'Alubias, pasta corta, tomate, zanahoria, apio y espinacas.', instructions: 'Cuece las verduras con tomate y alubias. Añade pasta y espinacas hasta que estén tiernas.', calories: 440, protein: 22, carbs: 70, fat: 9 },
  { id: 'dinner-carnivore', mealSlot: 'Cena', name: 'Hamburguesa sin pan con huevo', ingredients: 'Carne molida de res, huevo, queso y mantequilla.', instructions: 'Forma una hamburguesa y cocínala completamente en la sartén. Sirve con huevo y queso.', calories: 610, protein: 48, carbs: 2, fat: 45 },
];

function recipeIngredientProfile(ingredient: Ingredient): RecipeMicros {
  const name = normalizeIngredientText(ingredient.name);
  const known: { pattern: RegExp; values: RecipeMicros }[] = [
    { pattern: /lenteja/, values: { vitaminA: 0, vitaminC: 1.5, vitaminD: 0, vitaminE: 0.11, vitaminB12: 0, calcium: 19, iron: 3.3, potassium: 369, magnesium: 36, zinc: 1.3, phosphorus: 180, sugar: 1.8, fiber: 7.9, salt: 0.01, saturatedFat: 0.05 } },
    { pattern: /garbanzo|hummus/, values: { vitaminA: 1, vitaminC: 1.3, vitaminD: 0, vitaminE: 0.35, vitaminB12: 0, calcium: 49, iron: 2.9, potassium: 291, magnesium: 48, zinc: 1.5, phosphorus: 168, sugar: 4.8, fiber: 7.6, salt: 0.3, saturatedFat: 0.27 } },
    { pattern: /espinaca/, values: { vitaminA: 469, vitaminC: 28.1, vitaminD: 0, vitaminE: 2.03, vitaminB12: 0, calcium: 99, iron: 2.7, potassium: 558, magnesium: 79, zinc: 0.53, phosphorus: 49, sugar: 0.42, fiber: 2.2, salt: 0.2, saturatedFat: 0.06 } },
    { pattern: /zanahoria/, values: { vitaminA: 835, vitaminC: 5.9, vitaminD: 0, vitaminE: 0.66, vitaminB12: 0, calcium: 33, iron: 0.3, potassium: 320, magnesium: 12, zinc: 0.24, phosphorus: 35, sugar: 4.7, fiber: 2.8, salt: 0.17, saturatedFat: 0.03 } },
    { pattern: /tomate/, values: { vitaminA: 42, vitaminC: 13.7, vitaminD: 0, vitaminE: 0.54, vitaminB12: 0, calcium: 10, iron: 0.27, potassium: 237, magnesium: 11, zinc: 0.17, phosphorus: 24, sugar: 2.6, fiber: 1.2, salt: 0.01, saturatedFat: 0.03 } },
    { pattern: /brocoli/, values: { vitaminA: 31, vitaminC: 89.2, vitaminD: 0, vitaminE: 0.78, vitaminB12: 0, calcium: 47, iron: 0.73, potassium: 316, magnesium: 21, zinc: 0.41, phosphorus: 66, sugar: 1.7, fiber: 2.6, salt: 0.03, saturatedFat: 0.04 } },
    { pattern: /huevo/, values: { vitaminA: 160, vitaminC: 0, vitaminD: 2, vitaminE: 1.05, vitaminB12: 1.1, calcium: 56, iron: 1.75, potassium: 138, magnesium: 12, zinc: 1.29, phosphorus: 198, sugar: 0.37, fiber: 0, salt: 0.36, saturatedFat: 3.27 } },
    { pattern: /pollo|pavo/, values: { vitaminA: 6, vitaminC: 0, vitaminD: 0.1, vitaminE: 0.3, vitaminB12: 0.3, calcium: 15, iron: 1, potassium: 256, magnesium: 29, zinc: 1, phosphorus: 220, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: 1.0 } },
    { pattern: /salmon/, values: { vitaminA: 12, vitaminC: 0, vitaminD: 11, vitaminE: 3.6, vitaminB12: 3.2, calcium: 9, iron: 0.3, potassium: 384, magnesium: 30, zinc: 0.4, phosphorus: 250, sugar: 0, fiber: 0, salt: 0.1, saturatedFat: 2.5 } },
    { pattern: /aguacate/, values: { vitaminA: 7, vitaminC: 10, vitaminD: 0, vitaminE: 2.07, vitaminB12: 0, calcium: 12, iron: 0.55, potassium: 485, magnesium: 29, zinc: 0.64, phosphorus: 52, sugar: 0.66, fiber: 6.7, salt: 0.02, saturatedFat: 2.13 } },
    { pattern: /avena/, values: { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.42, vitaminB12: 0, calcium: 54, iron: 4.72, potassium: 429, magnesium: 177, zinc: 3.97, phosphorus: 523, sugar: 0.99, fiber: 10.6, salt: 0.01, saturatedFat: 1.22 } },
    { pattern: /platano|banana/, values: { vitaminA: 3, vitaminC: 8.7, vitaminD: 0, vitaminE: 0.1, vitaminB12: 0, calcium: 5, iron: 0.26, potassium: 358, magnesium: 27, zinc: 0.15, phosphorus: 22, sugar: 12.2, fiber: 2.6, salt: 0.01, saturatedFat: 0.11 } },
    { pattern: /aceite de oliva/, values: { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 14.4, vitaminB12: 0, calcium: 1, iron: 0.56, potassium: 1, magnesium: 0, zinc: 0, phosphorus: 0, sugar: 0, fiber: 0, salt: 0.01, saturatedFat: 13.8 } },
    { pattern: /arroz/, values: { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.04, vitaminB12: 0, calcium: 10, iron: 0.2, potassium: 35, magnesium: 12, zinc: 0.49, phosphorus: 43, sugar: 0.05, fiber: 0.4, salt: 0.01, saturatedFat: 0.08 } },
    { pattern: /leche|yogur|yogurt|kefir|requeson|queso/, values: { vitaminA: 46, vitaminC: 0.5, vitaminD: 1, vitaminE: 0.1, vitaminB12: 0.4, calcium: 120, iron: 0.1, potassium: 150, magnesium: 12, zinc: 0.6, phosphorus: 95, sugar: 4.8, fiber: 0, salt: 0.1, saturatedFat: 2.1 } },
  ];
  const profile = known.find(({ pattern }) => pattern.test(name))?.values;
  const fallback: RecipeMicros = /fruta|manzana|pera|platano|banana|naranja|fresa|mango|uva|kiwi|melon|pineapple|berry/.test(name)
    ? { vitaminA: 5, vitaminC: 12, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 12, iron: 0.3, potassium: 180, magnesium: 12, zinc: 0.1, phosphorus: 20, sugar: 10, fiber: 2, salt: 0, saturatedFat: 0.05 }
    : /semilla|chia|linaza|nuez|almendra|cacahuate|peanut|nut|sesamo/.test(name)
      ? { vitaminA: 1, vitaminC: 0, vitaminD: 0, vitaminE: 8, vitaminB12: 0, calcium: 140, iron: 3, potassium: 550, magnesium: 180, zinc: 2.5, phosphorus: 350, sugar: 4, fiber: 8, salt: 0.02, saturatedFat: 5 }
      : /pan|bread|harina|cereal|granola|avena|arroz|pasta|quinoa|cuscus/.test(name)
        ? { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 20, iron: 1.5, potassium: 100, magnesium: 40, zinc: 1, phosphorus: 100, sugar: 1.5, fiber: 3, salt: 0.2, saturatedFat: 0.2 }
        : /verdura|brocoli|coliflor|lechuga|pepino|calabacin|berenjena|pimiento|cebolla|zanahoria|champi|apio|esparrago|guisante|maiz/.test(name)
          ? { vitaminA: 60, vitaminC: 20, vitaminD: 0, vitaminE: 0.5, vitaminB12: 0, calcium: 35, iron: 0.7, potassium: 240, magnesium: 20, zinc: 0.3, phosphorus: 40, sugar: 2.5, fiber: 2.5, salt: 0.05, saturatedFat: 0.05 }
          : {};
  return { ...fallback, ...(ingredient.micros || {}), ...(profile || {}) };
}

export function generateRecipeLibrary(): CommunityRecipe[] {
  return recipeSeeds.map((recipe, index) => {
    const slot = recipe.mealSlot || 'Comida';
    const servingGrams = slot === 'Comida' ? 430 : slot === 'Cena' ? 380 : slot === 'Desayuno' ? 310 : 220;
    const ingredientMatches = recipe.ingredients.split(/[,;]+|\b(?:con|y)\b/i).map((part) => normalizeIngredientText(part)).map((part) => orderedNutritionAliases.find(({ alias }) => alias && (` ${part} `).includes(` ${alias} `))?.food).filter((food): food is Ingredient => Boolean(food));
    const estimatedMicros: RecipeMicros = completeRecipeMicros();
    const estimatedMacros = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    if (ingredientMatches.length) {
      const totalIngredientAmount = ingredientMatches.reduce((sum, ingredient) => sum + ingredient.amount, 0) || ingredientMatches.length;
      ingredientMatches.forEach((ingredient) => {
        const estimatedGrams = servingGrams * ingredient.amount / totalIngredientAmount;
        const ingredientProfile = recipeIngredientProfile(ingredient);
        const factor = estimatedGrams / 100;
        estimatedMacros.calories += ingredient.kcal * factor;
        estimatedMacros.protein += ingredient.protein * factor;
        estimatedMacros.carbs += ingredient.carbs * factor;
        estimatedMacros.fat += ingredient.fat * factor;
        for (const key of recipeMicroKeys.slice(0, 10)) {
          const nutrient = ingredientProfile[key];
          if (typeof nutrient === 'number' && Number.isFinite(nutrient)) estimatedMicros[key] = (estimatedMicros[key] || 0) + nutrient * estimatedGrams / 100;
        }
        const name = ingredient.name.toLocaleLowerCase('es').normalize('NFD').replace(/[\\u0300-\\u036f]/g, ' ');
        const fat = Math.max(0, ingredient.fat || 0);
        let extra: Pick<RecipeMicros, 'phosphorus' | 'sugar' | 'fiber' | 'salt' | 'saturatedFat'>;
        if (/pollo|pavo|ternera|res|cerdo|cordero|carne|jamon|bacon|tocino|salchicha/.test(name)) extra = { phosphorus: 200, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.32 };
        else if (/salmon|atun|pescado|bacalao|camaron|gamba|marisco/.test(name)) extra = { phosphorus: 210, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.22 };
        else if (/huevo|leche|queso|yogur|yogurt|requeson|kefir/.test(name)) extra = { phosphorus: 150, sugar: /leche|yogur|yogurt|kefir/.test(name) ? 4.5 : 1, fiber: 0, salt: 0.12, saturatedFat: fat * 0.62 };
        else if (/lenteja|garbanzo|frijol|alubia|soja|soya|tofu|edamame|hummus/.test(name)) extra = { phosphorus: 150, sugar: 1, fiber: 7, salt: 0.02, saturatedFat: fat * 0.08 };
        else if (/manzana|pera|platano|banana|naranja|fresa|mango|pina|papaya|uva|fruta|frutos rojos/.test(name)) extra = { phosphorus: 20, sugar: 10, fiber: 2, salt: 0, saturatedFat: fat * 0.08 };
        else if (/brocoli|espinaca|tomate|pimiento|pepino|calabacin|zanahoria|cebolla|lechuga|verdura|coliflor|champi/.test(name)) extra = { phosphorus: 40, sugar: 3, fiber: 2.5, salt: 0.05, saturatedFat: fat * 0.08 };
        else if (/arroz|avena|pasta|pan|tortilla|quinoa|cereal|harina|cuscus|polenta/.test(name)) extra = { phosphorus: 110, sugar: 1, fiber: /integral|avena|quinoa/.test(name) ? 4 : 2, salt: 0.3, saturatedFat: fat * 0.15 };
        else extra = { phosphorus: 80, sugar: 2, fiber: 1, salt: 0.1, saturatedFat: fat * 0.2 };
        for (const key of ['phosphorus', 'sugar', 'fiber', 'salt', 'saturatedFat'] as const) {
          const ingredientValue = ingredientProfile[key];
          const valuePer100g = typeof ingredientValue === 'number' && Number.isFinite(ingredientValue) ? ingredientValue : extra[key];
          estimatedMicros[key] = (estimatedMicros[key] || 0) + valuePer100g * estimatedGrams / 100;
        }
      });
    }
    return {
      ...recipe,
      ...(ingredientMatches.length ? {
        calories: Math.round(estimatedMacros.calories),
        protein: Math.round(estimatedMacros.protein * 10) / 10,
        carbs: Math.round(estimatedMacros.carbs * 10) / 10,
        fat: Math.round(estimatedMacros.fat * 10) / 10,
      } : {}),
      micros: estimatedMicros,
      servingGrams,
      author: communityAuthors[index % communityAuthors.length],
      image: recipeImages[recipe.id],
      nutritionAvailable: ingredientMatches.length > 0,
      nutritionEstimate: true,
      nutritionNote: ingredientMatches.length
        ? 'Macros y micronutrientes estimados sumando perfiles por ingrediente. La receta no especifica pesos exactos: se distribuye el peso de la ración según proporciones orientativas. Puede haber ingredientes sin perfil; los valores varían según cantidades reales, marca y cocción.'
        : 'No se han podido identificar ingredientes con perfil nutricional; no se muestran valores como si fueran verificados.',
    };
  });
}

export function recipeFitsDiet(recipe: CommunityRecipe, diet: DietaryPattern): boolean {
  if (diet === 'omnivore' || diet === 'flexitarian') return true;
  const text = normalizeIngredientText(`${recipe.name} ${recipe.ingredients}`);
  const meat = /\b(pollo|chicken|pavo|turkey|pato|duck|cerdo|pork|tocino|bacon|res|beef|ternera|entrecot|cordero|lamb|mutton|carne|roast beef|jamon|ham|chorizo|salchicha|sausage|venison|goat|goat meat)\b/.test(text);
  const seafood = /\b(salmon|atun|tuna|bacalao|cod|pescado|fish|sardina|trucha|merluza|camaron|shrimp|prawn|gamba|marisco|seafood|crab|lobster|mussel|clam|scallop|squid|octopus|anchovy)\b/.test(text);
  const egg = /\b(huevo|huevos|egg|eggs)\b/.test(text);
  const dairy = /\b(leche|milk|yogur|yoghurt|yogurt|queso|cheese|cheddar|ricotta|requeson|cottage cheese|kefir|mantequilla|butter|parmesano|parmesan|nata|cream|creme|crema de leche|sour cream|cream cheese|ghee)\b/.test(text) && !/\b(leche de coco|coconut milk|coconut cream)\b/.test(text);
  const honey = /\b(miel|honey)\b/.test(text);
  const plantFood = /\b(avena|oat|oats|platano|banana|frutos|berry|berries|fresa|strawberry|mango|coco|coconut|chia|pan|bread|pita|manzana|apple|almendra|almond|nuez|walnut|granola|cacahuate|peanut|crema de cacahuate|frijol|bean|beans|frijoles|lenteja|lentil|lentils|lentejas|garbanzo|chickpea|chickpeas|arroz|rice|pasta|noodle|noodles|quinoa|cuscus|couscous|patata|potato|papa|camote|sweet potato|espinaca|spinach|tomate|tomato|cebolla|onion|cilantro|coriander|zanahoria|carrot|pimiento|pepper|edamame|pepino|cucumber|remolacha|beetroot|crackers|pera|pear|coliflor|cauliflower|judias|green bean|judias verdes|champiñon|mushroom|champiñones|soba|brocoli|broccoli|calabacita|zucchini|courgette|alubias|polenta|verduras|vegetable|vegetables|aceite de oliva|olive oil|tahini|semillas|seed|seeds|limon|lemon|ajo|garlic|apio|celery|chocolate|flour|flour|sugar|herb|herbs|lettuce|cabbage|spinach|corn|lentil|tomato|aubergine|eggplant|celery|rice|dough|mushroom|carrot)\b/.test(text);
  if (diet === 'pescatarian') return !meat;
  if (diet === 'vegetarian' || diet === 'lactoVegetarian' || diet === 'ovoVegetarian') {
    if (meat || seafood) return false;
    if (diet === 'lactoVegetarian' && egg) return false;
    if (diet === 'ovoVegetarian' && dairy) return false;
    return true;
  }
  if (diet === 'vegan') return !meat && !seafood && !egg && !dairy && !honey;
  if (diet === 'carnivore') return !plantFood && (meat || seafood || egg || dairy);
  return true;
}

export function recommendDailyMealPlan(recipes: CommunityRecipe[], goals: DailyMacroGoals): Record<MealSlot, CommunityRecipe> {
  const options = mealSlots.map((slot) => recipes.filter((recipe) => recipe.mealSlot === slot));
  const best = {} as Record<MealSlot, CommunityRecipe>;
  if (options.some((items) => !items.length)) return best;
  let bestScore = Number.POSITIVE_INFINITY;
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const chosen: CommunityRecipe[] = [];
  const search = (slotIndex: number) => {
    if (slotIndex === mealSlots.length) {
      const score = ((totals.calories - goals.calories) / Math.max(goals.calories, 1)) ** 2
        + 1.5 * ((totals.protein - goals.protein) / Math.max(goals.protein, 1)) ** 2
        + 0.8 * ((totals.carbs - goals.carbs) / Math.max(goals.carbs, 1)) ** 2
        + 0.8 * ((totals.fat - goals.fat) / Math.max(goals.fat, 1)) ** 2;
      if (score < bestScore) {
        bestScore = score;
        mealSlots.forEach((slot, index) => { best[slot] = chosen[index]; });
      }
      return;
    }
    for (const recipe of options[slotIndex]) {
      chosen[slotIndex] = recipe;
      totals.calories += recipe.calories; totals.protein += recipe.protein; totals.carbs += recipe.carbs; totals.fat += recipe.fat;
      search(slotIndex + 1);
      totals.calories -= recipe.calories; totals.protein -= recipe.protein; totals.carbs -= recipe.carbs; totals.fat -= recipe.fat;
    }
  };
  search(0);
  return best;
}

export function shuffleRecipes<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

