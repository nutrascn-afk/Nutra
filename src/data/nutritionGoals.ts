export type NutritionSex = 'female' | 'male' | 'unspecified';
export type MicronutrientKey = 'vitaminA' | 'vitaminC' | 'vitaminD' | 'vitaminE' | 'vitaminB12' | 'calcium' | 'iron' | 'potassium' | 'magnesium' | 'zinc' | 'phosphorus' | 'sugar' | 'fiber' | 'salt' | 'saturatedFat';
export type DailyMacroGoals = { calories: number; protein: number; fat: number; carbs: number };

export const defaultMicronutrientTargets: Record<MicronutrientKey, number> = {
  vitaminA: 800, vitaminC: 80, vitaminD: 15, vitaminE: 15, vitaminB12: 2.4,
  calcium: 1000, iron: 14, potassium: 3000, magnesium: 375, zinc: 10,
  phosphorus: 700, sugar: 50, fiber: 25, salt: 5, saturatedFat: 20,
};

export function micronutrientTargetsFor(age?: number, sex?: NutritionSex) {
  if (!Number.isFinite(age) || (age as number) < 19) return defaultMicronutrientTargets;
  const years = age as number;
  const female = sex === 'female';
  const male = sex === 'male';
  return {
    vitaminA: female ? 700 : male ? 900 : 800,
    vitaminC: female ? 75 : male ? 90 : 80,
    vitaminD: years >= 71 ? 20 : 15,
    vitaminE: 15,
    vitaminB12: 2.4,
    calcium: years >= 71 || (female && years >= 51) ? 1200 : 1000,
    iron: female && years <= 50 ? 18 : male ? 8 : 14,
    potassium: female ? 2600 : male ? 3400 : 3000,
    magnesium: female ? (years <= 30 ? 310 : 320) : male ? (years <= 30 ? 400 : 420) : 375,
    zinc: female ? 8 : male ? 11 : 10,
    phosphorus: 700, sugar: 50, fiber: 25, salt: 5, saturatedFat: 20,
  };
}

export function calculateDailyMacroGoals(input: {
  age: number;
  biologicalSex: NutritionSex;
  heightCm: number;
  weightKg: number;
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'high';
  intention: 'lose' | 'maintain' | 'gain' | string;
}): DailyMacroGoals | null {
  const { age, biologicalSex, heightCm, weightKg, activityLevel, intention } = input;
  if (age < 18 || !Number.isFinite(age) || !Number.isFinite(heightCm) || !Number.isFinite(weightKg) || heightCm < 100 || heightCm > 230 || weightKg < 30 || weightKg > 300) return null;
  const restingEnergy = 10 * weightKg + 6.25 * heightCm - 5 * age + (biologicalSex === 'male' ? 5 : biologicalSex === 'female' ? -161 : -78);
  const activityFactors = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725 };
  const maintenance = restingEnergy * activityFactors[activityLevel];
  const calories = Math.round(Math.max(restingEnergy, maintenance * (intention === 'lose' ? 0.9 : intention === 'gain' ? 1.05 : 1)) / 10) * 10;
  return {
    calories,
    protein: Math.round((calories * 0.2) / 4),
    fat: Math.round((calories * 0.3) / 9),
    carbs: Math.round((calories * 0.5) / 4),
  };
}
