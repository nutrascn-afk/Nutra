import { getNutraFilePath, writeNutraFile } from '../components/auth-session';
import * as FileSystem from '../components/nutra-file-system';

export type RecipeMealLogInput = {
  name: string;
  grams: number;
  servingGrams: number;
  category: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  micronutrients?: Record<string, number | null | undefined>;
  dayKey?: string;
};

export async function addRecipeMealToToday(recipe: RecipeMealLogInput): Promise<{ meal: Record<string, any>; meals: Record<string, any>[]; day: string }> {
  const path = getNutraFilePath('nutra-data.json');
  if (!path) throw new Error('No se pudo acceder al registro de Hoy.');
  const exists = await FileSystem.getInfoAsync(path);
  const saved = exists.exists ? JSON.parse(await FileSystem.readAsStringAsync(path)) as Record<string, any> : {};
  const date = new Date();
  const day = recipe.dayKey || `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const factor = recipe.grams / Math.max(1, recipe.servingGrams);
  const meal = {
    id: `${Date.now()}-${Math.random()}`,
    name: recipe.name,
    category: recipe.category,
    grams: recipe.grams,
    calories: recipe.calories * factor,
    protein: recipe.protein * factor,
    carbs: recipe.carbs * factor,
    fat: recipe.fat * factor,
    micronutrients: Object.fromEntries(Object.entries(recipe.micronutrients || {}).map(([key, value]) => [key, typeof value === 'number' ? value * factor : null])),
    isDish: true,
  };
  const history = { ...(saved.mealHistory || {}) };
  const meals = [...(Array.isArray(history[day]) ? history[day] : saved.day === day && Array.isArray(saved.meals) ? saved.meals : []), meal];
  history[day] = meals;
  await writeNutraFile(path, JSON.stringify({
    ...saved,
    day,
    meals,
    mealHistory: history,
    selectedDate: day,
    checkIns: Array.isArray(saved.checkIns) ? saved.checkIns : [],
    bestStreak: Number(saved.bestStreak) || 0,
    waterHistory: saved.waterHistory || {},
    water: Number(saved.waterHistory?.[day] ?? saved.water) || 0,
  }));
  return { meal, meals, day };
}
