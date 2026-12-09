export type NutritionSex = 'female' | 'male' | 'unspecified';
export type MicronutrientKey = 'vitaminA' | 'vitaminB1' | 'vitaminB2' | 'vitaminB3' | 'vitaminB5' | 'vitaminB6' | 'vitaminB9' | 'vitaminB12' | 'vitaminC' | 'vitaminD' | 'vitaminE' | 'vitaminK' | 'biotin' | 'calcium' | 'chloride' | 'chromium' | 'copper' | 'fluoride' | 'phosphorus' | 'iron' | 'iodine' | 'magnesium' | 'manganese' | 'molybdenum' | 'potassium' | 'selenium' | 'sodium' | 'zinc' | 'sugar' | 'fiber' | 'salt' | 'saturatedFat';
export type DailyMacroGoals = { calories: number; protein: number; fat: number; carbs: number };

export const defaultMicronutrientTargets: Record<MicronutrientKey, number> = {
  vitaminA: 700, vitaminB1: 1.15, vitaminB2: 1.35, vitaminB3: 15.5, vitaminB5: 5,
  vitaminB6: 1.5, vitaminB9: 330, vitaminB12: 2.4, vitaminC: 75, vitaminD: 12.5,
  vitaminE: 12, vitaminK: 70, biotin: 30,
  calcium: 950, chloride: 2300, chromium: 30, copper: 1.2, fluoride: 3.4,
  phosphorus: 700, iron: 13.5, iodine: 150, magnesium: 325, manganese: 3,
  molybdenum: 65, potassium: 3500, selenium: 62.5, sodium: 1500, zinc: 9.5,
  sugar: 50, fiber: 25, salt: 5, saturatedFat: 20,
};

// Referencias AESAN para adultos; azúcar, sal y grasas saturadas son límites
// orientativos y no equivalen a necesidades de micronutrientes.
export function micronutrientTargetsFor(age?: number, sex?: NutritionSex) {
  if (!Number.isFinite(age) || (age as number) < 20) return defaultMicronutrientTargets;
  const years = age as number;
  const female = sex === 'female';
  const male = sex === 'male';
  return {
    vitaminA: female ? 650 : male ? 750 : 700,
    vitaminB1: female ? 1.1 : male ? 1.2 : 1.15,
    vitaminB2: female ? 1.2 : male ? 1.5 : 1.35,
    vitaminB3: female ? 14 : male ? 17 : 15.5,
    vitaminB5: 5,
    vitaminB6: female ? 1.3 : male ? 1.7 : 1.5,
    vitaminB9: 330,
    vitaminB12: 2.4,
    vitaminC: 75,
    vitaminD: years >= 70 ? 15 : 12.5,
    vitaminE: female ? 11 : male ? 13 : 12,
    vitaminK: 70,
    biotin: 30,
    calcium: years >= 70 || (female && years >= 50) ? 1200 : 950,
    chloride: 2300,
    chromium: female ? 25 : male ? 35 : 30,
    copper: female ? 1.1 : male ? 1.3 : 1.2,
    fluoride: female ? 3 : male ? 3.8 : 3.4,
    phosphorus: 700,
    iron: female && years < 50 ? 18 : male ? 9.1 : 13.5,
    iodine: 150,
    magnesium: female ? 300 : male ? 350 : 325,
    manganese: 3,
    molybdenum: 65,
    potassium: 3500,
    selenium: female ? 55 : male ? 70 : 62.5,
    sodium: 1500,
    zinc: female ? 8 : male ? 11 : 9.5,
    sugar: 50,
    fiber: 25,
    salt: 5,
    saturatedFat: 20,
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
