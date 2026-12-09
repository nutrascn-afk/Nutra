export type NutritionSex = 'female' | 'male' | 'unspecified';
export type MicronutrientKey = 'vitaminA' | 'vitaminC' | 'vitaminD' | 'vitaminE' | 'vitaminB12' | 'calcium' | 'iron' | 'potassium' | 'magnesium' | 'zinc' | 'phosphorus' | 'sugar' | 'fiber' | 'salt' | 'saturatedFat';
export type DailyMacroGoals = { calories: number; protein: number; fat: number; carbs: number };

export const defaultMicronutrientTargets: Record<MicronutrientKey, number> = {
  vitaminA: 700, vitaminC: 75, vitaminD: 12.5, vitaminE: 12, vitaminB12: 2.4,
  calcium: 950, iron: 13.5, potassium: 3500, magnesium: 325, zinc: 9.5,
  phosphorus: 700, sugar: 50, fiber: 25, salt: 5, saturatedFat: 20,
};

// Referencias AESAN para adultos; los valores de azúcar, sal y grasas saturadas
// son orientativos y no equivalen a necesidades de micronutrientes.
export function micronutrientTargetsFor(age?: number, sex?: NutritionSex) {
  if (!Number.isFinite(age) || (age as number) < 20) return defaultMicronutrientTargets;
  const years = age as number;
  const female = sex === 'female';
  const male = sex === 'male';
  const adultTargets = {
    vitaminA: female ? 650 : male ? 750 : 700,
    vitaminC: 75,
    vitaminD: years >= 70 ? 15 : 12.5,
    vitaminE: female ? 11 : male ? 13 : 12,
    vitaminB12: 2.4,
    calcium: years >= 70 || (female && years >= 50) ? 1200 : 950,
    iron: female && years < 50 ? 18 : male ? 9.1 : 13.5,
    potassium: 3500,
    magnesium: female ? 300 : male ? 350 : 325,
    zinc: female ? 8 : male ? 11 : 9.5,
    phosphorus: 700,
    sugar: 50,
    fiber: 25,
    salt: 5,
    saturatedFat: 20,
  };
  return adultTargets;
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
