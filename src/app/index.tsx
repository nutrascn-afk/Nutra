import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  ActivityIndicator,
  Animated,
  Dimensions,
  Image,
  Easing,
  PanResponder,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';
import { getNutraFilePath, restoreLocalAccountSession, writeNutraFile } from '../components/auth-session';
import { supabase } from '../components/supabase';
import { SwipeDismissScrollView, SwipeDismissView } from '../components/SwipeDismissScrollView';
import { NutraRefreshScrollView } from '../components/NutraRefreshScrollView';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from 'expo-camera';
import * as FileSystem from '../components/nutra-file-system';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { generateRecipeLibrary, inferRecipeIngredients, recipeFitsDiet, type DietaryPattern, type MealSlot } from '../data/socialRecipes';
import { defaultMicronutrientTargets, micronutrientTargetsFor } from '../data/nutritionGoals';
import { foodMicronutrientProfile } from '../data/recipeNutritionEstimate';
import * as ImagePicker from 'expo-image-picker';

const colors = {
  background: '#10110F',
  surface: '#1A1B19',
  raised: '#232420',
  text: '#F3F4EE',
  muted: '#9B9D94',
  green: '#E8FF64',
  forest: '#171813',
  mint: '#E8FF64',
  orange: '#C4C6B9',
  blue: '#E8FF64',
  purple: '#AEB0A4',
  pink: '#D0D1C8',
};

const mealCategories = [
  { name: 'Desayuno', time: '7:00 – 9:00', color: colors.orange, icon: '☀' },
  { name: 'Almuerzo', time: '10:00 – 12:00', color: colors.green, icon: '◒' },
  { name: 'Comida', time: '13:00 – 15:00', color: colors.purple, icon: '◉' },
  { name: 'Merienda', time: '16:00 – 18:00', color: colors.pink, icon: '◔' },
  { name: 'Cena', time: '19:00 – 21:00', color: colors.blue, icon: '☾' },
] as const;

type MealCategory = (typeof mealCategories)[number]['name'];
type InsulinProfile = { focus?: string; dietaryPattern?: DietaryPattern; clinicianInsulinPlan?: string; age?: number; biologicalSex?: 'female' | 'male' | 'unspecified' };
type MacroGoals = { calories: number; protein: number; fat: number; carbs: number };
const defaultMacroGoals: MacroGoals = { calories: 2100, protein: 140, fat: 65, carbs: 210 };
const fallbackMicroTargets: Record<MicronutrientKey, number> = defaultMicronutrientTargets;
type Micronutrients = {
  vitaminA: number | null;
  vitaminC: number | null;
  vitaminD: number | null;
  calcium: number | null;
  iron: number | null;
  potassium: number | null;
  vitaminE?: number | null;
  vitaminB12?: number | null;
  magnesium?: number | null;
  zinc?: number | null;
  phosphorus?: number | null;
  sugar?: number | null;
  fiber?: number | null;
  salt?: number | null;
  saturatedFat?: number | null;
};
type MicronutrientKey = keyof Micronutrients;
const micronutrientKeys: MicronutrientKey[] = ['vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminB12', 'calcium', 'iron', 'potassium', 'magnesium', 'zinc', 'phosphorus', 'sugar', 'fiber', 'salt', 'saturatedFat'];
function completeMicronutrients(values?: Partial<Micronutrients> | null): Micronutrients {
  return Object.fromEntries(micronutrientKeys.map((key) => [key, typeof values?.[key] === 'number' && Number.isFinite(values[key]) ? values[key] : 0])) as Micronutrients;
}
type MicroItem = { key: string; name: string; unit: string; reference: number };
const swipeMicroPages: { title: string; caption: string; items: MicroItem[] }[] = [
  {
    title: 'Vitaminas', caption: 'Aporte estimado de lo que has comido', items: [
      { key: 'vitaminA', name: 'Vitamina A', unit: 'µg', reference: 800 },
      { key: 'vitaminC', name: 'Vitamina C', unit: 'mg', reference: 80 },
      { key: 'vitaminD', name: 'Vitamina D', unit: 'µg', reference: 5 },
      { key: 'vitaminE', name: 'Vitamina E', unit: 'mg', reference: 12 },
      { key: 'vitaminB12', name: 'Vitamina B12', unit: 'µg', reference: 2.5 },
    ],
  },
  {
    title: 'Minerales', caption: 'Aporte estimado de lo que has comido', items: [
      { key: 'calcium', name: 'Calcio', unit: 'mg', reference: 800 },
      { key: 'iron', name: 'Hierro', unit: 'mg', reference: 14 },
      { key: 'potassium', name: 'Potasio', unit: 'mg', reference: 2000 },
      { key: 'magnesium', name: 'Magnesio', unit: 'mg', reference: 375 },
      { key: 'zinc', name: 'Zinc', unit: 'mg', reference: 10 },
    ],
  },
  {
    title: 'Otros', caption: 'Fósforo, azúcar, fibra, sal y grasas saturadas', items: [
      { key: 'phosphorus', name: 'Fósforo', unit: 'mg', reference: 700 },
      { key: 'sugar', name: 'Azúcar', unit: 'g', reference: 50 },
      { key: 'fiber', name: 'Fibra', unit: 'g', reference: 25 },
      { key: 'salt', name: 'Sal', unit: 'g', reference: 5 },
      { key: 'saturatedFat', name: 'Grasas saturadas', unit: 'g', reference: 20 },
    ],
  },
];
type NutritionFood = {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  micronutrients?: Micronutrients;
  ingredients?: { name: string; grams: number; inferred: boolean }[];
  searchTerms?: string;
  recipeServingGrams?: number;
  mealSlot?: MealCategory;
  image?: string;
};
type DishIngredient = { food: NutritionFood; grams: number; inferred: boolean };
type AiDishIngredient = {
  name: string; grams: number; inferred: boolean; calories: number; protein: number; carbs: number; fat: number;
  micronutrients: Micronutrients;
};
type Meal = NutritionFood & {
  id: string;
  category: MealCategory;
  grams: number;
  ingredients?: { name: string; grams: number; inferred: boolean }[];
  isDish?: boolean;
};

function NutrientSwipePage({
  page,
  meals,
  width,
  onContentHeight,
}: {
  page: (typeof swipeMicroPages)[number];
  meals: Meal[];
  width: number;
  onContentHeight: (height: number) => void;
}) {
  return (
    <View style={[styles.nutrientSwipePage, { width }]}>
      <View onLayout={({ nativeEvent }) => onContentHeight(nativeEvent.layout.height + 9)}>
      <View style={styles.nutrientSwipeHeading}>
        <View><Text style={styles.nutrientSwipeTitle}>{page.title}</Text><Text style={styles.nutrientSwipeCaption}>{page.caption}</Text></View>
        <Text style={styles.nutrientSwipeCount}>{page.items.length} nutrientes</Text>
      </View>
      {page.items.map((item) => {
        const values = meals.flatMap((meal) => {
          const value = getMealMicronutrients(meal)[item.key as keyof Micronutrients];
          return typeof value === 'number' && Number.isFinite(value) ? [value] : [];
        });
        const total = values.reduce((sum, value) => sum + value, 0);
        const percent = Math.min(total / item.reference, 1) * 100;
        return (
          <View key={item.key} style={styles.nutrientSwipeRow}>
            <View style={styles.nutrientSwipeRowHeader}>
              <Text style={styles.nutrientSwipeName}>{item.name}</Text>
              <Text style={styles.nutrientSwipeValue}>{values.length ? `${format(total)} ${item.unit}` : 'Sin dato'}</Text>
            </View>
            <View style={styles.nutrientProgressRail}>
              {Array.from({ length: 20 }, (_, index) => <View key={index} style={[styles.nutrientProgressDash, index < Math.round(percent / 5) && styles.nutrientProgressDashActive]} />)}
            </View>
            <Text style={styles.nutrientSwipeReference}>{values.length ? `${Math.round(total / item.reference * 100)}%` : 'Sin información del alimento'} · ref. orientativa {item.reference} {item.unit}</Text>
          </View>
        );
      })}
      </View>
    </View>
  );
}

function MacroProgressCard({ label, value, goal, unit, featured = false, overColor }: { label: string; value: number; goal: number; unit: string; featured?: boolean; overColor?: string }) {
  const progress = Math.max(0, Math.min(1, value / Math.max(goal, 1)));
  return (
    <View style={[styles.metricTile, featured && styles.metricTileFeatured]}>
      <View style={styles.metricTileCopy}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={[styles.metricTitle, featured && styles.metricTitleFeatured, overColor ? { color: overColor } : null]}>{label}</Text>
        <Text adjustsFontSizeToFit minimumFontScale={0.68} style={[styles.metricValue, featured && styles.metricValueFeatured, overColor ? { color: overColor } : null]}>
          {format(value)} <Text style={[featured ? styles.metricGoalFeatured : styles.metricGoal, overColor ? { color: overColor } : null]}>/ {format(goal)} {unit}</Text>
        </Text>
      </View>
      <RingProgress progress={progress} featured={featured} overColor={overColor} />
    </View>
  );
}

type SavedNutraData = {
  day: string;
  meals: Meal[];
  mealHistory?: Record<string, Meal[]>;
  waterHistory?: Record<string, number>;
  selectedDate?: string;
  water: number;
  checkIns: string[];
  bestStreak: number;
  lastMealIgnitionDay?: string;
};

const localDayKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function countCurrentStreak(checkIns: string[]) {
  const recordedDays = new Set(checkIns);
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!recordedDays.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);

  let streak = 0;
  while (recordedDays.has(localDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function scaleMicronutrients(values: Partial<Micronutrients> | null | undefined, factor: number): Micronutrients {
  const complete = completeMicronutrients(values);
  return Object.fromEntries(micronutrientKeys.map((key) => [key, (complete[key] ?? 0) * factor])) as Micronutrients;
}

const commonFoods: NutritionFood[] = [
  { name: 'Aguacate', calories: 160, protein: 2, carbs: 8.5, fat: 14.7 },
  { name: 'Arroz blanco cocido', calories: 130, protein: 2.7, carbs: 28, fat: 0.3 },
  { name: 'Avena', calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9 },
  { name: 'Lentejas cocidas', calories: 116, protein: 9, carbs: 20.1, fat: 0.4 },
  { name: 'Garbanzos cocidos', calories: 164, protein: 8.9, carbs: 27.4, fat: 2.6 },
  { name: 'Tomate', calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2 },
  { name: 'Pimiento', calories: 26, protein: 1, carbs: 6, fat: 0.3 },
  { name: 'Pimiento rojo', calories: 31, protein: 1, carbs: 6, fat: 0.3 },
  { name: 'Pimiento verde', calories: 20, protein: 0.9, carbs: 4.6, fat: 0.2 },
  { name: 'Cebolla', calories: 40, protein: 1.1, carbs: 9.3, fat: 0.1 },
  { name: 'Aceite de oliva', calories: 884, protein: 0, carbs: 0, fat: 100 },
  { name: 'Ajo', calories: 149, protein: 6.4, carbs: 33.1, fat: 0.5 },
  { name: 'Lechuga', calories: 15, protein: 1.4, carbs: 2.9, fat: 0.2 },
  { name: 'Atún en agua', calories: 116, protein: 25.5, carbs: 0, fat: 0.8 },
  { name: 'Banana', calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3 },
  { name: 'Batata cocida', calories: 90, protein: 2, carbs: 20.7, fat: 0.2 },
  { name: 'Brócoli', calories: 34, protein: 2.8, carbs: 6.6, fat: 0.4 },
  { name: 'Carne magra de ternera cruda', calories: 143, protein: 21.5, carbs: 0, fat: 6 },
  { name: 'Carne magra de ternera cocida', calories: 196, protein: 29.1, carbs: 0, fat: 8 },
  { name: 'Carne picada de vacuno 90% magra', calories: 176, protein: 20, carbs: 0, fat: 10 },
  { name: 'Carne magra de cerdo cruda', calories: 143, protein: 21.3, carbs: 0, fat: 5.2 },
  { name: 'Lomo de cerdo cocido', calories: 196, protein: 27, carbs: 0, fat: 8 },
  { name: 'Pechuga de pollo cruda', calories: 120, protein: 22.5, carbs: 0, fat: 2.6 },
  { name: 'Muslo de pollo asado sin piel', calories: 179, protein: 25, carbs: 0, fat: 8.1 },
  { name: 'Pechuga de pavo asada', calories: 147, protein: 30, carbs: 0, fat: 2.1 },
  { name: 'Cordero magro cocido', calories: 206, protein: 25.5, carbs: 0, fat: 10.9 },
  { name: 'Cordero magro a la plancha', calories: 220, protein: 26, carbs: 0, fat: 12 },
  { name: 'Pescado blanco (merluza)', calories: 86, protein: 17.2, carbs: 0, fat: 1.3 },
  { name: 'Merluza cocida', calories: 90, protein: 19.1, carbs: 0, fat: 1.2 },
  { name: 'Merluza frita rebozada', calories: 190, protein: 17, carbs: 9, fat: 9 },
  { name: 'Bacalao crudo', calories: 82, protein: 17.8, carbs: 0, fat: 0.7 },
  { name: 'Bacalao cocido', calories: 89, protein: 19, carbs: 0, fat: 0.7 },
  { name: 'Bacalao frito rebozado', calories: 210, protein: 18, carbs: 9, fat: 10 },
  { name: 'Salmón crudo', calories: 208, protein: 20.4, carbs: 0, fat: 13.4 },
  { name: 'Salmón frito a la sartén', calories: 245, protein: 22, carbs: 0, fat: 17 },
  { name: 'Atún fresco', calories: 144, protein: 23.3, carbs: 0, fat: 4.9 },
  { name: 'Atún a la plancha', calories: 184, protein: 25, carbs: 0, fat: 9 },
  { name: 'Sardinas en conserva', calories: 208, protein: 24.6, carbs: 0, fat: 11.5 },
  { name: 'Sardinas fritas', calories: 250, protein: 23, carbs: 0, fat: 18 },
  { name: 'Trucha cocida', calories: 168, protein: 23.8, carbs: 0, fat: 7.4 },
  { name: 'Trucha frita', calories: 220, protein: 23, carbs: 0, fat: 14 },
  { name: 'Dorada al horno', calories: 119, protein: 20, carbs: 0, fat: 4 },
  { name: 'Dorada frita', calories: 180, protein: 20, carbs: 0, fat: 9 },
  { name: 'Lubina al horno', calories: 124, protein: 23, carbs: 0, fat: 3 },
  { name: 'Lubina frita', calories: 190, protein: 22, carbs: 0, fat: 10 },
  { name: 'Gambas cocidas', calories: 99, protein: 24, carbs: 0.2, fat: 0.3 },
  { name: 'Gambas salteadas', calories: 130, protein: 24, carbs: 1, fat: 4 },
  { name: 'Langostinos cocidos', calories: 99, protein: 24, carbs: 0.2, fat: 0.3 },
  { name: 'Langostinos salteados', calories: 130, protein: 24, carbs: 1, fat: 4 },
  { name: 'Pulpo cocido', calories: 82, protein: 14.9, carbs: 2.2, fat: 1 },
  { name: 'Pulpo a la plancha', calories: 115, protein: 16, carbs: 2, fat: 4 },
  { name: 'Calamar cocido', calories: 92, protein: 15.6, carbs: 3.1, fat: 1.4 },
  { name: 'Calamar frito', calories: 175, protein: 15, carbs: 10, fat: 8 },
  { name: 'Ternera frita a la sartén', calories: 242, protein: 27, carbs: 0, fat: 14 },
  { name: 'Carne picada de vacuno 90% magra cocida', calories: 230, protein: 28.5, carbs: 0, fat: 12.8 },
  { name: 'Carne picada de vacuno 90% magra frita', calories: 255, protein: 27, carbs: 0, fat: 16 },
  { name: 'Cerdo magro cocido', calories: 196, protein: 27, carbs: 0, fat: 8 },
  { name: 'Cerdo magro frito', calories: 260, protein: 27, carbs: 0, fat: 16 },
  { name: 'Lomo de cerdo frito', calories: 255, protein: 29, carbs: 0, fat: 14 },
  { name: 'Pechuga de pollo frita sin rebozar', calories: 215, protein: 30, carbs: 0, fat: 10 },
  { name: 'Pollo empanado frito', calories: 280, protein: 24, carbs: 15, fat: 14 },
  { name: 'Muslo de pollo frito sin piel', calories: 230, protein: 25, carbs: 0, fat: 13 },
  { name: 'Pechuga de pavo frita', calories: 220, protein: 30, carbs: 0, fat: 10 },
  { name: 'Cordero magro frito', calories: 280, protein: 25.5, carbs: 0, fat: 16 },
  { name: 'Huevo cocido', calories: 155, protein: 12.6, carbs: 1.1, fat: 10.6 },
  { name: 'Huevo frito', calories: 196, protein: 13.6, carbs: 0.8, fat: 14.8 },
  { name: 'Patata frita casera', calories: 312, protein: 3.4, carbs: 41, fat: 15 },
  { name: 'Arroz frito', calories: 163, protein: 3.5, carbs: 31, fat: 3.1 },
  { name: 'Brócoli cocido', calories: 35, protein: 2.4, carbs: 7.2, fat: 0.4 },
  { name: 'Brócoli salteado', calories: 65, protein: 2.5, carbs: 8, fat: 3.5 },
  { name: 'Avena cocida con agua', calories: 71, protein: 2.5, carbs: 12, fat: 1.5 },
  { name: 'Batata frita casera', calories: 250, protein: 2.5, carbs: 39, fat: 9 },
  { name: 'Zanahoria cocida', calories: 35, protein: 0.8, carbs: 8.2, fat: 0.2 },
  { name: 'Zanahoria frita', calories: 75, protein: 1, carbs: 9, fat: 4 },
  { name: 'Caramelo duro', calories: 394, protein: 0, carbs: 98.3, fat: 0.2 },
  { name: 'Macarrones secos (trigo)', calories: 371, protein: 13, carbs: 75, fat: 1.5 },
  { name: 'Macarrones cocidos (trigo)', calories: 158, protein: 5.8, carbs: 30.9, fat: 0.9 },
  { name: 'Macarrones integrales secos', calories: 352, protein: 13.9, carbs: 73.4, fat: 2.5 },
  { name: 'Macarrones integrales cocidos', calories: 149, protein: 6, carbs: 30.1, fat: 1.7 },
  { name: 'Macarrones de huevo secos', calories: 384, protein: 14.2, carbs: 71.3, fat: 4.4 },
  { name: 'Macarrones de huevo cocidos', calories: 138, protein: 4.5, carbs: 25.2, fat: 2.1 },
  { name: 'Macarrones sin gluten secos (maíz y arroz)', calories: 357, protein: 7, carbs: 80, fat: 1.5 },
  { name: 'Macarrones sin gluten cocidos (maíz y arroz)', calories: 151, protein: 3.2, carbs: 33.5, fat: 0.5 },
  { name: 'Macarrones de lenteja roja secos', calories: 352, protein: 25, carbs: 60, fat: 2.5 },
  { name: 'Macarrones de lenteja roja cocidos', calories: 116, protein: 9, carbs: 20, fat: 0.5 },
  { name: 'Coditos secos (macarrones de trigo)', calories: 371, protein: 13, carbs: 75, fat: 1.5 },
  { name: 'Coditos cocidos (macarrones de trigo)', calories: 158, protein: 5.8, carbs: 30.9, fat: 0.9 },
  { name: 'Espaguetis secos (spaghetti de trigo)', calories: 371, protein: 13, carbs: 75, fat: 1.5 },
  { name: 'Espaguetis cocidos (spaghetti de trigo)', calories: 158, protein: 5.8, carbs: 30.9, fat: 0.9 },
  { name: 'Espaguetis integrales secos', calories: 352, protein: 13.9, carbs: 73.4, fat: 2.5 },
  { name: 'Espaguetis integrales cocidos', calories: 149, protein: 6, carbs: 30.1, fat: 1.7 },
  { name: 'Espaguetis de huevo secos', calories: 384, protein: 14.2, carbs: 71.3, fat: 4.4 },
  { name: 'Espaguetis de huevo cocidos', calories: 138, protein: 4.5, carbs: 25.2, fat: 2.1 },
  { name: 'Espaguetis sin gluten secos (maíz y arroz)', calories: 357, protein: 7, carbs: 80, fat: 1.5 },
  { name: 'Espaguetis sin gluten cocidos (maíz y arroz)', calories: 151, protein: 3.2, carbs: 33.5, fat: 0.5 },
  { name: 'Espaguetis de lenteja roja secos', calories: 352, protein: 25, carbs: 60, fat: 2.5 },
  { name: 'Espaguetis de lenteja roja cocidos', calories: 116, protein: 9, carbs: 20, fat: 0.5 },
  { name: 'Espaguetis finos secos (spaghettini)', calories: 371, protein: 13, carbs: 75, fat: 1.5 },
  { name: 'Espaguetis finos cocidos (spaghettini)', calories: 158, protein: 5.8, carbs: 30.9, fat: 0.9 },
  { name: 'Chocolate con leche', calories: 535, protein: 7.6, carbs: 59.4, fat: 29.7 },
  { name: 'Chocolate negro', calories: 598, protein: 7.8, carbs: 45.9, fat: 42.6 },
  { name: 'Chuches / golosinas', calories: 350, protein: 3, carbs: 80, fat: 0.5 },
  { name: 'Bebida de cola', calories: 42, protein: 0, carbs: 10.6, fat: 0 },
  { name: 'Bebida energética', calories: 45, protein: 0, carbs: 11, fat: 0 },
  { name: 'Bebida isotónica', calories: 26, protein: 0, carbs: 6.5, fat: 0 },
  { name: 'Agua', calories: 0, protein: 0, carbs: 0, fat: 0 },
  { name: 'Refresco de cola', calories: 42, protein: 0, carbs: 10.6, fat: 0 },
  { name: 'Zumo de naranja', calories: 45, protein: 0.7, carbs: 10.4, fat: 0.2 },
  { name: 'Huevo', calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5 },
  { name: 'Limón', calories: 29, protein: 1.1, carbs: 9.3, fat: 0.3 },
  { name: 'Leche entera', calories: 61, protein: 3.2, carbs: 4.8, fat: 3.3 },
  { name: 'Manzana', calories: 52, protein: 0.3, carbs: 13.8, fat: 0.2 },
  { name: 'Naranja', calories: 47, protein: 0.9, carbs: 11.8, fat: 0.1 },
  { name: 'Pan integral', calories: 247, protein: 13, carbs: 41, fat: 4.2 },
  { name: 'Pechuga de pollo cocida', calories: 165, protein: 31, carbs: 0, fat: 3.6 },
  { name: 'Papa cocida', calories: 87, protein: 1.9, carbs: 20.1, fat: 0.1 },
  { name: 'Pera', calories: 57, protein: 0.4, carbs: 15.2, fat: 0.1 },
  { name: 'Queso panela', calories: 200, protein: 20, carbs: 2, fat: 12 },
  { name: 'Salmón cocido', calories: 206, protein: 22, carbs: 0, fat: 12.4 },
  { name: 'Fresa', calories: 32, protein: 0.7, carbs: 7.7, fat: 0.3 },
  { name: 'Zanahoria', calories: 41, protein: 0.9, carbs: 9.6, fat: 0.2 },
  { name: 'Tortilla de maíz', calories: 218, protein: 5.7, carbs: 44.6, fat: 2.9 },
  { name: 'Yogur natural', calories: 61, protein: 3.5, carbs: 4.7, fat: 3.3 },
];

const commonMicronutrients: Record<string, Micronutrients> = {
  'Aguacate': { vitaminA: 7, vitaminC: 10, vitaminD: 0, calcium: 12, iron: 0.55, potassium: 485 },
  'Arroz blanco cocido': { vitaminA: 0, vitaminC: 0, vitaminD: 0, calcium: 10, iron: 0.2, potassium: 35 },
  'Avena': { vitaminA: 0, vitaminC: 0, vitaminD: 0, calcium: 54, iron: 4.7, potassium: 429 },
  'Tomate': { vitaminA: 42, vitaminC: 13.7, vitaminD: 0, calcium: 10, iron: 0.27, potassium: 237 },
  'Cebolla': { vitaminA: 0, vitaminC: 7.4, vitaminD: 0, calcium: 23, iron: 0.21, potassium: 146 },
  'Ajo': { vitaminA: 0, vitaminC: 31.2, vitaminD: 0, calcium: 181, iron: 1.7, potassium: 401 },
  'Lechuga': { vitaminA: 370, vitaminC: 9.2, vitaminD: 0, calcium: 36, iron: 0.86, potassium: 194 },
  'Lentejas cocidas': { vitaminA: 1, vitaminC: 1.5, vitaminD: 0, vitaminE: 0.11, vitaminB12: 0, calcium: 19, iron: 3.3, potassium: 369, magnesium: 36, zinc: 1.3, phosphorus: 180, sugar: 1.8, fiber: 7.9, salt: 0.01, saturatedFat: 0.05 },
  'Garbanzos cocidos': { vitaminA: 1, vitaminC: 1.3, vitaminD: 0, calcium: 49, iron: 2.9, potassium: 291, magnesium: 48, zinc: 1.5 },
  'Atún en agua': { vitaminA: 10, vitaminC: 0, vitaminD: 1.7, calcium: 11, iron: 1.3, potassium: 237 },
  'Banana': { vitaminA: 3, vitaminC: 8.7, vitaminD: 0, calcium: 5, iron: 0.26, potassium: 358 },
  'Batata cocida': { vitaminA: 709, vitaminC: 2.4, vitaminD: 0, calcium: 38, iron: 0.69, potassium: 475 },
  'Brócoli': { vitaminA: 31, vitaminC: 89.2, vitaminD: 0, calcium: 47, iron: 0.73, potassium: 316 },
  'Huevo': { vitaminA: 160, vitaminC: 0, vitaminD: 2, calcium: 56, iron: 1.75, potassium: 138 },
  'Limón': { vitaminA: 1, vitaminC: 53, vitaminD: 0, calcium: 26, iron: 0.6, potassium: 138 },
  'Leche entera': { vitaminA: 46, vitaminC: 0, vitaminD: 1.3, calcium: 113, iron: 0.03, potassium: 132 },
  'Manzana': { vitaminA: 3, vitaminC: 4.6, vitaminD: 0, calcium: 6, iron: 0.12, potassium: 107 },
  'Naranja': { vitaminA: 11, vitaminC: 53.2, vitaminD: 0, calcium: 40, iron: 0.1, potassium: 181 },
  'Pechuga de pollo cocida': { vitaminA: 6, vitaminC: 0, vitaminD: 0.1, calcium: 15, iron: 1, potassium: 256 },
  'Papa cocida': { vitaminA: 0, vitaminC: 13, vitaminD: 0, calcium: 5, iron: 0.31, potassium: 379 },
  'Pera': { vitaminA: 1, vitaminC: 4.3, vitaminD: 0, calcium: 9, iron: 0.18, potassium: 116 },
  'Salmón cocido': { vitaminA: 12, vitaminC: 0, vitaminD: 11, calcium: 9, iron: 0.34, potassium: 384 },
  'Fresa': { vitaminA: 1, vitaminC: 58.8, vitaminD: 0, calcium: 16, iron: 0.41, potassium: 153 },
  'Zanahoria': { vitaminA: 835, vitaminC: 5.9, vitaminD: 0, calcium: 33, iron: 0.3, potassium: 320 },
  'Tortilla de maíz': { vitaminA: 0, vitaminC: 0, vitaminD: 0, calcium: 81, iron: 1.2, potassium: 114 },
  'Yogur natural': { vitaminA: 27, vitaminC: 0.5, vitaminD: 0.1, calcium: 121, iron: 0.05, potassium: 155 },
};

function estimatedMicronutrientsForFood(food: NutritionFood): Micronutrients {
  const name = normalizeFoodName(food.name);
  const empty: Micronutrients = { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0, vitaminB12: 0, calcium: 0, iron: 0, potassium: 0, magnesium: 0, zinc: 0, phosphorus: 0, sugar: 0, fiber: 0, salt: 0, saturatedFat: 0 };
  let estimate: Micronutrients = empty;
  const specificProfiles: { pattern: RegExp; values: Partial<Micronutrients> }[] = [
    { pattern: /lenteja/, values: { vitaminA: 0, vitaminC: 1.5, vitaminD: 0, vitaminE: 0.11, vitaminB12: 0, calcium: 19, iron: 3.3, potassium: 369, magnesium: 36, zinc: 1.3, phosphorus: 180, sugar: 1.8, fiber: 7.9, salt: 0.01, saturatedFat: 0.05 } },
    { pattern: /garbanzo/, values: { vitaminA: 1, vitaminC: 1.3, vitaminD: 0, vitaminE: 0.35, vitaminB12: 0, calcium: 49, iron: 2.9, potassium: 291, magnesium: 48, zinc: 1.5, phosphorus: 168, sugar: 4.8, fiber: 7.6, salt: 0.02, saturatedFat: 0.27 } },
    { pattern: /espinaca/, values: { vitaminA: 469, vitaminC: 28.1, vitaminD: 0, vitaminE: 2.03, vitaminB12: 0, calcium: 99, iron: 2.71, potassium: 558, magnesium: 79, zinc: 0.53, phosphorus: 49, sugar: 0.42, fiber: 2.2, salt: 0.2, saturatedFat: 0.06 } },
    { pattern: /zanahoria/, values: { vitaminA: 835, vitaminC: 5.9, vitaminD: 0, vitaminE: 0.66, vitaminB12: 0, calcium: 33, iron: 0.3, potassium: 320, magnesium: 12, zinc: 0.24, phosphorus: 35, sugar: 4.7, fiber: 2.8, salt: 0.17, saturatedFat: 0.03 } },
    { pattern: /tomate/, values: { vitaminA: 42, vitaminC: 13.7, vitaminD: 0, vitaminE: 0.54, vitaminB12: 0, calcium: 10, iron: 0.27, potassium: 237, magnesium: 11, zinc: 0.17, phosphorus: 24, sugar: 2.6, fiber: 1.2, salt: 0.01, saturatedFat: 0.03 } },
    { pattern: /brocoli/, values: { vitaminA: 31, vitaminC: 89.2, vitaminD: 0, vitaminE: 0.78, vitaminB12: 0, calcium: 47, iron: 0.73, potassium: 316, magnesium: 21, zinc: 0.41, phosphorus: 66, sugar: 1.7, fiber: 2.6, salt: 0.03, saturatedFat: 0.04 } },
    { pattern: /arroz blanco cocido/, values: { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.04, vitaminB12: 0, calcium: 10, iron: 0.2, potassium: 35, magnesium: 12, zinc: 0.49, phosphorus: 43, sugar: 0.05, fiber: 0.4, salt: 0.01, saturatedFat: 0.08 } },
    { pattern: /avena/, values: { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.42, vitaminB12: 0, calcium: 54, iron: 4.72, potassium: 429, magnesium: 177, zinc: 3.97, phosphorus: 523, sugar: 0.99, fiber: 10.6, salt: 0.01, saturatedFat: 1.22 } },
    { pattern: /aguacate/, values: { vitaminA: 7, vitaminC: 10, vitaminD: 0, vitaminE: 2.07, vitaminB12: 0, calcium: 12, iron: 0.55, potassium: 485, magnesium: 29, zinc: 0.64, phosphorus: 52, sugar: 0.66, fiber: 6.7, salt: 0.02, saturatedFat: 2.13 } },
    { pattern: /banana|platano/, values: { vitaminA: 3, vitaminC: 8.7, vitaminD: 0, vitaminE: 0.1, vitaminB12: 0, calcium: 5, iron: 0.26, potassium: 358, magnesium: 27, zinc: 0.15, phosphorus: 22, sugar: 12.2, fiber: 2.6, salt: 0.01, saturatedFat: 0.11 } },
  ];
  const specific = specificProfiles.find(({ pattern }) => pattern.test(name))?.values;
  const catalogueProfile = foodMicronutrientProfile(food.name);

  if (/^(agua|agua mineral|agua con gas)$/.test(name) || /refresco|cola|bebida energetica|bebida isotonica|caramelo|golosina|chuche/.test(name)) {
    estimate = empty;
  } else if (/aceite|oil|mantequilla|margarina/.test(name)) {
    estimate = { ...empty, vitaminE: /aceite de oliva|olive oil/.test(name) ? 14.4 : 2.3 };
  } else if (/batata|boniato|camote|sweet potato/.test(name)) {
    estimate = { vitaminA: 709, vitaminC: 2.4, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 38, iron: 0.7, potassium: 475, magnesium: 27, zinc: 0.3 };
  } else if (/papa|patata|potato/.test(name)) {
    estimate = { vitaminA: 0, vitaminC: 13, vitaminD: 0, vitaminE: 0.01, vitaminB12: 0, calcium: 5, iron: 0.31, potassium: 379, magnesium: 22, zinc: 0.3 };
  } else if (/higado|viscera/.test(name)) {
    estimate = { vitaminA: 6500, vitaminC: 20, vitaminD: 1, vitaminE: 0.6, vitaminB12: 60, calcium: 8, iron: 6.5, potassium: 300, magnesium: 20, zinc: 4 };
  } else if (/salmon|atun|pescado|merluza|bacalao|sardina|trucha|dorada|lubina|marisco|gamba|camaron|langostino|pulpo|calamar|mejillon|almeja|ostra/.test(name)) {
    estimate = { vitaminA: 20, vitaminC: 0, vitaminD: 4, vitaminE: 1.5, vitaminB12: 3, calcium: 25, iron: 1, potassium: 300, magnesium: 30, zinc: 1 };
  } else if (/pollo|pavo|ternera|vacuno|res|cerdo|cordero|carne|hamburguesa|jamon|chorizo|salchicha|bacon|salami|panceta|conejo|venado|ciervo|pato|pavo|higado/.test(name)) {
    const proteinFactor = Math.max(0.5, Math.min(1.8, food.protein / 20));
    estimate = { vitaminA: 5, vitaminC: 0, vitaminD: 0.2, vitaminE: 0.4, vitaminB12: 2.5 * proteinFactor, calcium: 15, iron: 1.5 * proteinFactor, potassium: 280 * proteinFactor, magnesium: 25, zinc: 2.5 * proteinFactor };
  } else if (/lenteja|garbanzo|frijol|alubia|soja|soya|tofu|legumbre/.test(name)) {
    estimate = { vitaminA: 2, vitaminC: 1.5, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 35, iron: 3, potassium: 350, magnesium: 45, zinc: 1.5 };
  } else if (/huevo|leche|queso|yogur|yogurt|crema/.test(name)) {
    estimate = { vitaminA: 70, vitaminC: 0.5, vitaminD: 1, vitaminE: 0.5, vitaminB12: 0.8, calcium: 120, iron: 0.5, potassium: 140, magnesium: 15, zinc: 1 };
  } else if (/manzana|pera|platano|banana|naranja|mandarina|limon|lima|pomelo|uva|fresa|arandano|frambuesa|mora|cereza|melocoton|nectarina|albaricoque|ciruela|mango|pina|papaya|sandia|melon|kiwi|coco|granada|guayaba|maracuya|lichi|caqui|higo|datil|carambola|guanabana|chirimoya|membrillo|nispero|kumquat|yaca|jackfruit|durian|fruta|tuna de nopal/.test(name)) {
    const citrusOrBerry = /naranja|mandarina|limon|lima|pomelo|fresa|arandano|frambuesa|kiwi|guayaba|papaya/.test(name);
    const orangeFruit = /mango|papaya|albaricoque|melon|mamey/.test(name);
    estimate = { vitaminA: orangeFruit ? 50 : 5, vitaminC: citrusOrBerry ? 35 : 8, vitaminD: 0, vitaminE: 0.4, vitaminB12: 0, calcium: 15, iron: 0.3, potassium: 180, magnesium: 15, zinc: 0.2 };
  } else if (/brocoli|coliflor|repollo|espinaca|lechuga|col rizada|acelga|berza|coles|tomate|pimiento|pepino|calabacin|berenjena|zanahoria|cebolla|ajo|puerro|apio|esparrago|judia|guisante|maiz|calabaza|champi|seta|rabano|remolacha|nabo|chirivia|alcachofa|hinojo|okra|quingombo|yuca|mandioca|taro|name|berro|rucula|endibia|escarola|chayote|jicama|palmito|nopal/.test(name)) {
    const leafy = /espinaca|lechuga|col rizada|acelga|berza|berro|rucula|endibia|escarola/.test(name);
    const carotenoid = leafy || /zanahoria|calabaza/.test(name);
    const vitaminC = /brocoli|pimiento|coliflor|berro|coles/.test(name) ? 45 : 12;
    estimate = { vitaminA: carotenoid ? 250 : 15, vitaminC, vitaminD: /champi|seta/.test(name) ? 0.2 : 0, vitaminE: 0.5, vitaminB12: 0, calcium: leafy ? 70 : 25, iron: leafy ? 1.5 : 0.6, potassium: 260, magnesium: leafy ? 35 : 18, zinc: 0.4 };
  } else if (/arroz|avena|pasta|macarron|espaguet|codito|pan|tortilla|quinoa|cereal|harina|maiz/.test(name)) {
    const whole = /integral|avena|quinoa/.test(name);
    estimate = { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: whole ? 0.4 : 0.1, vitaminB12: 0, calcium: 20, iron: whole ? 2 : 1, potassium: whole ? 180 : 90, magnesium: whole ? 70 : 25, zinc: whole ? 1.5 : 0.7 };
  } else if (food.protein > 8) {
    estimate = { vitaminA: 5, vitaminC: 0, vitaminD: 0.2, vitaminE: 0.3, vitaminB12: 1.2, calcium: 20, iron: 1.2, potassium: 220, magnesium: 25, zinc: 1.5 };
  } else {
    estimate = { vitaminA: 2, vitaminC: 1, vitaminD: 0, vitaminE: 0.2, vitaminB12: 0, calcium: 10, iron: 0.3, potassium: 60, magnesium: 8, zinc: 0.2 };
  }

  // Los valores ausentes se completan con estimaciones genéricas por grupo de alimento.
  const extended: Pick<Micronutrients, 'phosphorus' | 'sugar' | 'fiber' | 'salt' | 'saturatedFat'> = (() => {
    const fat = Math.max(0, food.fat || 0);
    if (/^(agua|agua mineral|agua con gas)$/.test(name)) return { phosphorus: 0, sugar: 0, fiber: 0, salt: 0, saturatedFat: 0 };
    if (/aceite|oil|mantequilla|margarina/.test(name)) return { phosphorus: 0, sugar: 0, fiber: 0, salt: 0.02, saturatedFat: fat * (/mantequilla|margarina|butter/.test(name) ? 0.65 : 0.14) };
    if (/pollo|pavo|ternera|vacuno|res|cerdo|cordero|carne|hamburguesa|jamon|chorizo|salchicha|bacon|salami|panceta|conejo|venado|ciervo|pato/.test(name)) return { phosphorus: 200, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.32 };
    if (/salmon|atun|pescado|merluza|bacalao|sardina|trucha|dorada|lubina|marisco|gamba|camaron|langostino|pulpo|calamar|mejillon|almeja|ostra/.test(name)) return { phosphorus: 210, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.22 };
    if (/huevo|leche|queso|yogur|yogurt|crema/.test(name)) return { phosphorus: 150, sugar: /leche|yogur|yogurt/.test(name) ? 4.5 : 1, fiber: 0, salt: 0.12, saturatedFat: fat * 0.62 };
    if (/lenteja|garbanzo|frijol|alubia|soja|soya|tofu|legumbre/.test(name)) return { phosphorus: 150, sugar: 1, fiber: 7, salt: 0.02, saturatedFat: fat * 0.08 };
    if (/manzana|pera|platano|banana|naranja|mandarina|limon|lima|pomelo|uva|fresa|arandano|frambuesa|mora|cereza|melocoton|nectarina|albaricoque|ciruela|mango|pina|papaya|sandia|melon|kiwi|coco|granada|guayaba|maracuya|higo|datil|fruta/.test(name)) return { phosphorus: 20, sugar: 10, fiber: 2, salt: 0, saturatedFat: fat * 0.08 };
    if (/brocoli|coliflor|repollo|espinaca|lechuga|col rizada|acelga|berza|coles|tomate|pimiento|pepino|calabacin|berenjena|zanahoria|cebolla|ajo|puerro|apio|esparrago|judia|guisante|maiz|calabaza|champi|seta|rabano|remolacha|nabo|alcachofa|hinojo|okra|quingombo|yuca|mandioca|berro|rucula|endibia|chayote|nopal/.test(name)) return { phosphorus: 40, sugar: 3, fiber: 2.5, salt: 0.05, saturatedFat: fat * 0.08 };
    if (/arroz|avena|pasta|macarron|espaguet|codito|pan|tortilla|quinoa|cereal|harina|maiz/.test(name)) return { phosphorus: 110, sugar: 1, fiber: /integral|avena|quinoa/.test(name) ? 4 : 2, salt: 0.3, saturatedFat: fat * 0.15 };
    return { phosphorus: 80, sugar: 2, fiber: 1, salt: 0.1, saturatedFat: fat * 0.2 };
  })();
  estimate = { ...estimate, ...extended };
  const provided = { ...commonMicronutrients[food.name], ...commonMicronutrientsForAlias(name), ...food.micronutrients };
  return Object.fromEntries(micronutrientKeys.map((key) => {
    const value = specific?.[key] ?? catalogueProfile[key] ?? provided[key];
    return [key, typeof value === 'number' && Number.isFinite(value) ? value : estimate[key]];
  })) as Micronutrients;
}

function getMealMicronutrients(meal: Meal): Micronutrients {
  const existing = meal.micronutrients || {};
  const factor = Math.max(0, Number(meal.grams) || 0) / 100;
  const per100 = factor > 0 ? {
    name: meal.name,
    calories: meal.calories / factor,
    protein: meal.protein / factor,
    carbs: meal.carbs / factor,
    fat: meal.fat / factor,
  } : meal;
  const estimated = estimatedMicronutrientsForFood(per100);
  const isCatalogueFood = commonFoods.some((food) => normalizeFoodName(food.name) === normalizeFoodName(meal.name));
  return Object.fromEntries(micronutrientKeys.map((key) => {
    const value = existing[key];
    if (!isCatalogueFood && typeof value === 'number' && Number.isFinite(value)) return [key, value];
    return [key, (estimated[key] ?? 0) * factor];
  })) as Micronutrients;
}

function commonMicronutrientsForAlias(name: string): Partial<Micronutrients> | undefined {
  if (/^(papa|patata) cocida$/.test(name)) return { vitaminA: 0, vitaminC: 13, vitaminD: 0, vitaminE: 0.01, vitaminB12: 0, calcium: 5, iron: 0.31, potassium: 379, magnesium: 22, zinc: 0.3 };
  if (/^(papa|patata) frita/.test(name)) return { vitaminA: 0, vitaminC: 8, vitaminD: 0, vitaminE: 2, vitaminB12: 0, calcium: 15, iron: 0.8, potassium: 535, magnesium: 25, zinc: 0.4 };
  if (/^(batata|boniato) cocida$/.test(name)) return { vitaminA: 709, vitaminC: 2.4, vitaminD: 0, vitaminE: 0.3, vitaminB12: 0, calcium: 38, iron: 0.7, potassium: 475, magnesium: 27, zinc: 0.3 };
  return undefined;
}

function commonMicronutrientsForFood(name: string): Micronutrients {
  const normalized = normalizeFoodName(name);
  const isPasta = normalized.includes('macarron') || normalized.includes('espaguet') || normalized.includes('codito');
  if (!isPasta) {
    const food = commonFoods.find((candidate) => normalizeFoodName(candidate.name) === normalized);
    return estimatedMicronutrientsForFood(food || { name, calories: 0, protein: 0, carbs: 0, fat: 0 });
  }
  const cooked = normalized.includes('cocido');
  if (normalized.includes('lenteja')) return cooked
    ? { vitaminA: 1, vitaminC: 0, vitaminD: 0, vitaminE: 0.2, vitaminB12: 0, calcium: 12, iron: 2.2, potassium: 230, magnesium: 27, zinc: 1.2 }
    : { vitaminA: 1, vitaminC: 0, vitaminD: 0, vitaminE: 0.5, vitaminB12: 0, calcium: 29, iron: 6.5, potassium: 700, magnesium: 80, zinc: 3 };
  if (normalized.includes('sin gluten')) return cooked
    ? { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.1, vitaminB12: 0, calcium: 5, iron: 0.6, potassium: 30, magnesium: 5, zinc: 0.2 }
    : { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.2, vitaminB12: 0, calcium: 13, iron: 1.5, potassium: 70, magnesium: 10, zinc: 0.5 };
  if (normalized.includes('integral')) return cooked
    ? { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.1, vitaminB12: 0, calcium: 15, iron: 1.8, potassium: 96, magnesium: 56, zinc: 1.3 }
    : { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.4, vitaminB12: 0, calcium: 25, iron: 3.6, potassium: 350, magnesium: 130, zinc: 3 };
  if (normalized.includes('huevo')) return cooked
    ? { vitaminA: 18, vitaminC: 0, vitaminD: 0.2, vitaminE: 0.2, vitaminB12: 0.03, calcium: 12, iron: 1.1, potassium: 38, magnesium: 17, zinc: 0.5 }
    : { vitaminA: 85, vitaminC: 0, vitaminD: 0.9, vitaminE: 0.6, vitaminB12: 0.15, calcium: 21, iron: 2.4, potassium: 244, magnesium: 58, zinc: 1.3 };
  return cooked
    ? { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.06, vitaminB12: 0, calcium: 7, iron: 1.28, potassium: 44, magnesium: 18, zinc: 0.51 }
    : { vitaminA: 0, vitaminC: 0, vitaminD: 0, vitaminE: 0.1, vitaminB12: 0, calcium: 18, iron: 3.9, potassium: 237, magnesium: 57, zinc: 1.5 };
}

const dishIngredientAliases: { aliases: string[]; foodName: string; defaultGrams: number }[] = [
  { aliases: ['pechuga de pollo', 'pollo'], foodName: 'Pechuga de pollo cocida', defaultGrams: 120 },
  { aliases: ['carne de ternera', 'ternera', 'vacuno', 'carne de res', 'res', 'bistec'], foodName: 'Carne magra de ternera cocida', defaultGrams: 120 },
  { aliases: ['carne de cerdo', 'cerdo', 'puerco', 'chancho'], foodName: 'Cerdo magro cocido', defaultGrams: 120 },
  { aliases: ['arroz'], foodName: 'Arroz blanco cocido', defaultGrams: 150 },
  { aliases: ['aceite de oliva', 'aceite'], foodName: 'Aceite de oliva', defaultGrams: 10 },
  { aliases: ['tomate', 'jitomate'], foodName: 'Tomate', defaultGrams: 80 },
  { aliases: ['cebolla'], foodName: 'Cebolla', defaultGrams: 30 },
  { aliases: ['ajo'], foodName: 'Ajo', defaultGrams: 3 },
  { aliases: ['lechuga'], foodName: 'Lechuga', defaultGrams: 40 },
  { aliases: ['atun', 'atún'], foodName: 'Atún en agua', defaultGrams: 80 },
  { aliases: ['huevo', 'huevos'], foodName: 'Huevo cocido', defaultGrams: 50 },
  { aliases: ['pasta', 'macarrones'], foodName: 'Macarrones cocidos (trigo)', defaultGrams: 150 },
  { aliases: ['espaguetis'], foodName: 'Espaguetis cocidos (spaghetti de trigo)', defaultGrams: 150 },
  { aliases: ['aguacate'], foodName: 'Aguacate', defaultGrams: 50 },
  { aliases: ['brocoli', 'brócoli'], foodName: 'Brócoli cocido', defaultGrams: 80 },
  { aliases: ['zanahoria'], foodName: 'Zanahoria cocida', defaultGrams: 60 },
  { aliases: ['avena'], foodName: 'Avena', defaultGrams: 40 },
  { aliases: ['platano', 'plátano', 'banana'], foodName: 'Banana', defaultGrams: 120 },
  { aliases: ['salmon', 'salmón'], foodName: 'Salmón cocido', defaultGrams: 120 },
  { aliases: ['merluza'], foodName: 'Merluza cocida', defaultGrams: 120 },
  { aliases: ['patata', 'papa'], foodName: 'Papa cocida', defaultGrams: 150 },
  { aliases: ['pan'], foodName: 'Pan integral', defaultGrams: 40 },
  { aliases: ['yogur', 'yogurt'], foodName: 'Yogur natural', defaultGrams: 125 },
  { aliases: ['leche'], foodName: 'Leche entera', defaultGrams: 200 },
  { aliases: ['fresa', 'fresas'], foodName: 'Fresa', defaultGrams: 80 },
  { aliases: ['manzana'], foodName: 'Manzana', defaultGrams: 150 },
  { aliases: ['naranja'], foodName: 'Naranja', defaultGrams: 150 },
  { aliases: ['pera'], foodName: 'Pera', defaultGrams: 150 },
  { aliases: ['queso'], foodName: 'Queso panela', defaultGrams: 30 },
  { aliases: ['tortilla'], foodName: 'Tortilla de maíz', defaultGrams: 30 },
  { aliases: ['lentejas'], foodName: 'Lentejas cocidas', defaultGrams: 150 },
  { aliases: ['garbanzos'], foodName: 'Garbanzos cocidos', defaultGrams: 150 },
];

function parseDishDescription(description: string) {
  const catalogPhrasesWithCon = [...commonFoods].map((food) => normalizeFoodName(food.name)).filter((name) => name.includes(' con ')).sort((a, b) => b.length - a.length);
  const protectedDescription = catalogPhrasesWithCon.reduce((text, phrase) => text.split(phrase).join(phrase.replace(/\bcon\b/g, '__FOOD_CON__')), normalizeFoodName(description));
  const chunks = protectedDescription.split(/[,;+]|\b(?:con|mas)\b|\by\b(?![^()]*\))/i).map((part) => part.replace(/__FOOD_CON__/g, 'con').trim()).filter(Boolean);
  const ingredients: DishIngredient[] = [];
  const unrecognized: string[] = [];
  const orderedFoods = [...commonFoods].sort((a, b) => normalizeFoodName(b.name).length - normalizeFoodName(a.name).length);
  const orderedAliases = [...dishIngredientAliases].sort((a, b) => Math.max(...b.aliases.map((alias) => alias.length)) - Math.max(...a.aliases.map((alias) => alias.length)));
  for (const chunk of chunks) {
    const normalizedChunk = normalizeFoodName(chunk);
    const quantity = chunk.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|ml|l|litros?)?\b/i);
    const catalogText = normalizedChunk.replace(/\d+(?:[.,]\d+)?\s*(?:kg|kilos?|g|gr|gramos?|ml|l|litros?)?\b/g, ' ').replace(/\s+/g, ' ').trim();
    const ingredientText = catalogText.replace(/\b(?:de|del|la|el|las|los|un|una|unos|unas)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const catalogFood = orderedFoods.find((candidate) => catalogText.includes(normalizeFoodName(candidate.name)));
    const ingredientWords = ingredientText.split(/\s+/).filter(Boolean);
    const match = orderedAliases.find((item) => item.aliases.some((alias) => {
      const aliasWords = normalizeFoodName(alias).split(/\s+/).filter(Boolean);
      return ingredientWords.some((_, wordIndex) => aliasWords.every((word, aliasIndex) => foodWordMatches(word, ingredientWords[wordIndex + aliasIndex] || '')));
    }));
    const food = catalogFood ?? (match ? commonFoods.find((candidate) => candidate.name === match.foodName) : undefined);
    if (!food) {
      unrecognized.push(chunk);
      continue;
    }
    const value = quantity ? Number(quantity[1].replace(',', '.')) : 0;
    const unit = quantity?.[2]?.toLowerCase();
    const inferred = !quantity;
    const defaultGrams = match?.defaultGrams ?? 100;
    const grams = !quantity ? defaultGrams
      : unit === 'kg' || unit?.startsWith('kilo') ? value * 1000
        : unit === 'l' || unit?.startsWith('litro') ? value * 1000
          : unit === 'ml' || unit === 'g' || unit === 'gr' || unit?.startsWith('gramo') || value >= 10 ? value
            : value * defaultGrams;
    ingredients.push({ food: { ...food, micronutrients: commonMicronutrientsForFood(food.name) }, grams: Math.max(1, grams), inferred });
  }
  return { ingredients, unrecognized };
}
function foodIconFor(name: string) {
  const food = normalizeFoodName(name);
  if (/^agua(?: mineral| con gas)?$/.test(food)) return '🥤';
  if (/coca|cola|refresco|bebida|zumo|jugo|cafe|te\b|cerveza|vino|sidra|horchata|powerade|gatorade|aquarius|monster|red bull/.test(food)) return '🥤';
  if (/salsa|ketchup|catsup|mayonesa|mostaza|barbacoa|tabasco/.test(food)) return '🥣';
  if (/chocolate|caramelo|chuche|golosina|dulce|galleta|pastel|helado/.test(food)) return '🍫';
  if (/salmon|atun|pescado|camaron|gamba|merluza|bacalao|sardina|trucha/.test(food)) return '🐟';
  if (/huevo/.test(food)) return '🥚';
  if (/pollo|pavo|cerdo|res|carne|ternera|jamon|chorizo|salchicha/.test(food)) return '🍗';
  if (/leche|queso|yogur|yogurt|nata|mantequilla/.test(food)) return '🥛';
  if (/arroz/.test(food)) return '🍚';
  if (/macarron|espaguet|codito|pasta/.test(food)) return '🍝';
  if (/avena|pan|quinoa|tortilla|cereal/.test(food)) return '🌾';
  if (/brocoli|zanahoria|lechuga|espinaca|cebolla|tomate|jitomate|pepino|papa|patata|batata|verdura|ensalada|ajo|maiz/.test(food)) return '🥦';
  if (/aguacate|banana|platano|manzana|naranja|pera|limon|fresa|fruta|mango|uva|pina|melon|sandia|papaya|durazno|melocoton/.test(food)) return '🍎';
  if (/lenteja|frijol|garbanzo|legumbre|soya|soja/.test(food)) return '🫘';
  return '✦';
}

function addMissingCommonMicronutrients(meal: Meal): Meal {
  const grams = Math.max(meal.grams, 1);
  const estimate = estimatedMicronutrientsForFood({
    name: meal.name,
    calories: meal.calories * 100 / grams,
    protein: meal.protein * 100 / grams,
    carbs: meal.carbs * 100 / grams,
    fat: meal.fat * 100 / grams,
  });
  const availablePer100 = meal.micronutrients ? Object.fromEntries(micronutrientKeys.map((key) => {
    const stored = meal.micronutrients?.[key];
    const estimated = estimate[key];
    const storedPer100 = typeof stored === 'number' && Number.isFinite(stored) ? stored * 100 / grams : NaN;
    return [key, Number.isFinite(storedPer100) ? storedPer100 : estimated];
  })) as Micronutrients : commonMicronutrientsForFood(meal.name);
  return { ...meal, micronutrients: scaleMicronutrients(availablePer100, grams / 100) };
}

const format = (value: number) =>
  Number(value || 0).toLocaleString('es-MX', { maximumFractionDigits: 1 });
const excessTone = (ratio: number) => {
  if (ratio < 1.05) return undefined;
  if (ratio < 1.2) return '#D64545';
  if (ratio < 1.5) return '#C62828';
  if (ratio < 2) return '#B71C1C';
  return '#7F1D1D';
};
const normalizeFoodName = (value: string) =>
  value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const singularizeFoodWord = (word: string) => {
  if (word.length > 5 && word.endsWith('ces')) return `${word.slice(0, -3)}z`;
  if (word.length > 4 && /[^aeiou]es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s')) return word.slice(0, -1);
  return word;
};
const foodWordDistance = (left: string, right: string) => {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[right.length];
};
const foodWordMatches = (queryWord: string, candidateWord: string) => {
  const query = singularizeFoodWord(queryWord);
  const candidate = singularizeFoodWord(candidateWord);
  if (query === candidate || candidate.startsWith(query) || (query.length >= 4 && candidate.includes(query))) return true;
  const maxDistance = Math.max(query.length, candidate.length) >= 9 ? 2 : 1;
  return query.length >= 5 && candidate.length >= 5 && foodWordDistance(query, candidate) <= maxDistance;
};
const getRecipeIngredientsForDisplay = (recipe: { name: string; ingredients?: string; instructions?: string }) => {
  const saved = recipe.ingredients?.split(/[,;\n]+/).map((ingredient) => ingredient.trim()).filter(Boolean) || [];
  return saved.length ? saved : inferRecipeIngredients(recipe.name, recipe.instructions || '');
};
const vitaminMicroKeys = ['vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminB12'];
const mineralMicroKeys = ['calcium', 'iron', 'potassium', 'magnesium', 'zinc'];
const otherMicroKeys = ['phosphorus', 'sugar', 'fiber', 'salt', 'saturatedFat'];
const microDisplayName = (key: string) => ({ vitaminC: 'Vit. C', vitaminA: 'Vit. A', vitaminD: 'Vit. D', calcium: 'Calcio', iron: 'Hierro', potassium: 'Potasio', magnesium: 'Magnesio', zinc: 'Zinc', vitaminE: 'Vit. E', vitaminB12: 'B12', phosphorus: 'Fósforo', sugar: 'Azúcar', fiber: 'Fibra', salt: 'Sal', saturatedFat: 'Grasas saturadas' }[key] || key);
const microDisplayUnit = (key: string) => ['vitaminA', 'vitaminD', 'vitaminB12'].includes(key) ? 'µg' : ['sugar', 'fiber', 'salt', 'saturatedFat'].includes(key) ? 'g' : 'mg';

type MeatProfile = { animal: string; calories: number; protein: number; fat: number };
const globalMeatProfiles: MeatProfile[] = [
  { animal: 'ternera', calories: 143, protein: 21.5, fat: 6 },
  { animal: 'vacuno', calories: 143, protein: 21.5, fat: 6 },
  { animal: 'vaca', calories: 143, protein: 21.5, fat: 6 },
  { animal: 'buey', calories: 150, protein: 21, fat: 7 },
  { animal: 'toro', calories: 143, protein: 21.5, fat: 6 },
  { animal: 'búfalo', calories: 131, protein: 26, fat: 2 },
  { animal: 'bisonte', calories: 143, protein: 28, fat: 2.4 },
  { animal: 'cerdo', calories: 143, protein: 21.3, fat: 5.2 },
  { animal: 'jabalí', calories: 122, protein: 22, fat: 3 },
  { animal: 'cordero', calories: 206, protein: 25.5, fat: 10.9 },
  { animal: 'oveja', calories: 206, protein: 25.5, fat: 10.9 },
  { animal: 'cabra', calories: 143, protein: 27, fat: 3 },
  { animal: 'cabrito', calories: 143, protein: 27, fat: 3 },
  { animal: 'pollo', calories: 120, protein: 22.5, fat: 2.6 },
  { animal: 'pavo', calories: 147, protein: 30, fat: 2.1 },
  { animal: 'pato', calories: 201, protein: 18, fat: 14 },
  { animal: 'ganso', calories: 161, protein: 22, fat: 8 },
  { animal: 'codorniz', calories: 134, protein: 21.8, fat: 4.5 },
  { animal: 'paloma', calories: 142, protein: 24, fat: 4 },
  { animal: 'faisán', calories: 133, protein: 24, fat: 3 },
  { animal: 'perdiz', calories: 120, protein: 25, fat: 2 },
  { animal: 'pintada', calories: 158, protein: 24, fat: 6 },
  { animal: 'avestruz', calories: 145, protein: 22, fat: 4 },
  { animal: 'ciervo', calories: 158, protein: 30, fat: 3.5 },
  { animal: 'venado', calories: 158, protein: 30, fat: 3.5 },
  { animal: 'alce', calories: 134, protein: 22, fat: 4 },
  { animal: 'reno', calories: 150, protein: 22, fat: 7 },
  { animal: 'antílope', calories: 150, protein: 23, fat: 5 },
  { animal: 'liebre', calories: 173, protein: 34, fat: 3.5 },
  { animal: 'conejo', calories: 173, protein: 33, fat: 3.5 },
  { animal: 'caballo', calories: 133, protein: 21, fat: 5 },
  { animal: 'camello', calories: 140, protein: 22, fat: 5 },
  { animal: 'yak', calories: 120, protein: 23, fat: 3 },
  { animal: 'canguro', calories: 98, protein: 22, fat: 1.5 },
  { animal: 'llama', calories: 120, protein: 23, fat: 3 },
  { animal: 'capibara', calories: 150, protein: 22, fat: 7 },
  { animal: 'cocodrilo', calories: 104, protein: 22, fat: 1.5 },
  { animal: 'caimán', calories: 110, protein: 22, fat: 2 },
];

function getMeatMacros(profile: MeatProfile, preparation: 'cruda' | 'cocida' | 'frita') {
  if (preparation === 'cruda') return { calories: profile.calories, protein: profile.protein, fat: profile.fat };
  const protein = profile.protein * (preparation === 'cocida' ? 1.2 : 1.12);
  const fat = profile.fat * 1.1 + (preparation === 'frita' ? 5 : 0);
  return { calories: Math.round(protein * 4 + fat * 9), protein: Math.round(protein * 10) / 10, fat: Math.round(fat * 10) / 10 };
}

const generatedMeatFoods = globalMeatProfiles.flatMap((profile) => {
  const preparations = ['cruda', 'cocida', 'frita'] as const;
  return preparations.flatMap((preparation) => {
    const macros = getMeatMacros(profile, preparation);
    const makeFood = (name: string): NutritionFood => ({ name, ...macros, carbs: 0 });
    return [
      makeFood(`Carne de ${profile.animal} ${preparation}`),
      makeFood(`Carne picada de ${profile.animal} ${preparation}`),
      makeFood(`Hamburguesa de ${profile.animal} ${preparation}`),
    ];
  });
});
const existingCatalogNames = new Set(commonFoods.map((food) => normalizeFoodName(food.name)));
commonFoods.push(...generatedMeatFoods.filter((food) => {
  const name = normalizeFoodName(food.name);
  if (existingCatalogNames.has(name)) return false;
  existingCatalogNames.add(name);
  return true;
}));

const mincedBeefLeanness = [95, 90, 85, 80, 70];
for (const animal of ['vacuno', 'ternera']) {
  for (const leanPercent of mincedBeefLeanness) {
    const fat = 100 - leanPercent;
    const protein = 17 + (leanPercent - 70) * 0.2;
    const raw: NutritionFood = { name: `Carne picada de ${animal} ${leanPercent}% magra cruda`, calories: Math.round(protein * 4 + fat * 9), protein, carbs: 0, fat };
    const cookedProtein = protein * 1.2;
    const cookedFat = fat * 1.1;
    const cooked: NutritionFood = { name: `Carne picada de ${animal} ${leanPercent}% magra cocida`, calories: Math.round(cookedProtein * 4 + cookedFat * 9), protein: Math.round(cookedProtein * 10) / 10, carbs: 0, fat: Math.round(cookedFat * 10) / 10 };
    const friedFat = fat * 1.1 + 5;
    const friedProtein = protein * 1.12;
    const fried: NutritionFood = { name: `Carne picada de ${animal} ${leanPercent}% magra frita`, calories: Math.round(friedProtein * 4 + friedFat * 9), protein: Math.round(friedProtein * 10) / 10, carbs: 0, fat: Math.round(friedFat * 10) / 10 };
    const burgerRaw: NutritionFood = { ...raw, name: `Hamburguesa de ${animal} ${leanPercent}% magra cruda` };
    const burgerCooked: NutritionFood = { ...cooked, name: `Hamburguesa de ${animal} ${leanPercent}% magra cocida` };
    const burgerFried: NutritionFood = { ...fried, name: `Hamburguesa de ${animal} ${leanPercent}% magra frita` };
    for (const food of [raw, cooked, fried, burgerRaw, burgerCooked, burgerFried]) {
      const name = normalizeFoodName(food.name);
      if (!existingCatalogNames.has(name)) {
        commonFoods.push(food);
        existingCatalogNames.add(name);
      }
    }
  }
}

const specialtyMeatFoods: NutritionFood[] = [
  { name: 'Hígado de ternera', calories: 135, protein: 20, carbs: 3.9, fat: 3.6 },
  { name: 'Hígado de cerdo', calories: 134, protein: 21, carbs: 2.5, fat: 3.7 },
  { name: 'Hígado de pollo', calories: 119, protein: 16.9, carbs: 0.7, fat: 4.8 },
  { name: 'Hígado de cordero', calories: 139, protein: 20.4, carbs: 1.8, fat: 5.0 },
  { name: 'Corazón de ternera', calories: 112, protein: 17.7, carbs: 0.1, fat: 3.9 },
  { name: 'Corazón de cerdo', calories: 148, protein: 17.3, carbs: 0, fat: 8.3 },
  { name: 'Corazón de pollo', calories: 153, protein: 15.6, carbs: 0.7, fat: 9.3 },
  { name: 'Riñón de ternera', calories: 99, protein: 17.4, carbs: 0.3, fat: 3.1 },
  { name: 'Riñón de cerdo', calories: 100, protein: 16.5, carbs: 0.9, fat: 3.3 },
  { name: 'Lengua de ternera', calories: 224, protein: 15.9, carbs: 0, fat: 17.1 },
  { name: 'Lengua de cerdo', calories: 225, protein: 16.3, carbs: 0, fat: 17.2 },
  { name: 'Sesos de ternera', calories: 143, protein: 10.9, carbs: 1.1, fat: 10.3 },
  { name: 'Sesos de cordero', calories: 122, protein: 10.4, carbs: 1.0, fat: 8.6 },
  { name: 'Mollejas de ternera', calories: 236, protein: 16, carbs: 0, fat: 12 },
  { name: 'Mollejas de pollo', calories: 94, protein: 17.7, carbs: 0, fat: 2.1 },
  { name: 'Callos de ternera cocidos', calories: 94, protein: 11.7, carbs: 0, fat: 4.1 },
  { name: 'Sangre de cerdo', calories: 81, protein: 18, carbs: 0, fat: 0.3 },
  { name: 'Morcilla de arroz', calories: 310, protein: 10, carbs: 18, fat: 22 },
  { name: 'Morcilla de cebolla', calories: 280, protein: 9, carbs: 14, fat: 20 },
  { name: 'Jamón serrano', calories: 241, protein: 31, carbs: 0.1, fat: 13 },
  { name: 'Jamón ibérico', calories: 305, protein: 31, carbs: 0.5, fat: 19 },
  { name: 'Jamón cocido', calories: 116, protein: 19, carbs: 1.5, fat: 3.5 },
  { name: 'Bacon', calories: 541, protein: 37, carbs: 1.4, fat: 42 },
  { name: 'Panceta de cerdo', calories: 518, protein: 9.3, carbs: 0, fat: 53 },
  { name: 'Tocino', calories: 650, protein: 9, carbs: 0, fat: 70 },
  { name: 'Chorizo', calories: 455, protein: 24, carbs: 2, fat: 38 },
  { name: 'Salchicha fresca de cerdo', calories: 301, protein: 16, carbs: 1.5, fat: 25 },
  { name: 'Salchicha de pollo', calories: 195, protein: 17, carbs: 2, fat: 13 },
  { name: 'Salchicha de pavo', calories: 172, protein: 19, carbs: 2, fat: 9 },
  { name: 'Salchicha tipo Frankfurt', calories: 270, protein: 12, carbs: 3, fat: 23 },
  { name: 'Salami', calories: 407, protein: 22, carbs: 1.5, fat: 34 },
  { name: 'Pepperoni', calories: 494, protein: 23, carbs: 1.2, fat: 44 },
  { name: 'Mortadela', calories: 311, protein: 16, carbs: 3, fat: 25 },
  { name: 'Sobrasada', calories: 530, protein: 12, carbs: 2, fat: 54 },
  { name: 'Cecina', calories: 250, protein: 39, carbs: 0.5, fat: 9 },
  { name: 'Carne seca tipo jerky', calories: 410, protein: 33, carbs: 11, fat: 25 },
  { name: 'Carne deshidratada', calories: 350, protein: 45, carbs: 5, fat: 15 },
  { name: 'Pastrami de vacuno', calories: 147, protein: 22, carbs: 1.5, fat: 5 },
  { name: 'Roast beef', calories: 170, protein: 29, carbs: 0, fat: 5 },
  { name: 'Hamburguesa mixta de vacuno y cerdo', calories: 250, protein: 18, carbs: 0, fat: 19 },
  { name: 'Hamburguesa de vacuno 95% magra', calories: 130, protein: 22, carbs: 0, fat: 4 },
  { name: 'Hamburguesa de vacuno 90% magra', calories: 176, protein: 20, carbs: 0, fat: 10 },
  { name: 'Hamburguesa de vacuno 85% magra', calories: 215, protein: 18, carbs: 0, fat: 15 },
  { name: 'Hamburguesa de vacuno 80% magra', calories: 254, protein: 17, carbs: 0, fat: 20 },
  { name: 'Hamburguesa de vacuno 70% magra', calories: 330, protein: 15, carbs: 0, fat: 30 },
  { name: 'Hamburguesa de pollo empanada', calories: 230, protein: 18, carbs: 13, fat: 12 },
  { name: 'Hamburguesa de pavo empanada', calories: 220, protein: 19, carbs: 12, fat: 11 },
  { name: 'Albóndigas de ternera', calories: 250, protein: 17, carbs: 8, fat: 16 },
  { name: 'Albóndigas de cerdo', calories: 270, protein: 16, carbs: 7, fat: 20 },
  { name: 'Albóndigas de pollo', calories: 180, protein: 19, carbs: 6, fat: 9 },
  { name: 'Albóndigas mixtas de vacuno y cerdo', calories: 260, protein: 17, carbs: 7, fat: 18 },
];
for (const food of specialtyMeatFoods) {
  const name = normalizeFoodName(food.name);
  if (!existingCatalogNames.has(name)) {
    commonFoods.push(food);
    existingCatalogNames.add(name);
  }
}

type CatalogProfile = { name: string; calories: number; protein: number; carbs: number; fat: number };

const fishProfiles: CatalogProfile[] = [
  { name: 'salmón', calories: 208, protein: 20.4, carbs: 0, fat: 13.4 },
  { name: 'atún', calories: 132, protein: 28, carbs: 0, fat: 1 },
  { name: 'merluza', calories: 90, protein: 17, carbs: 0, fat: 2 },
  { name: 'bacalao', calories: 82, protein: 18, carbs: 0, fat: 0.7 },
  { name: 'sardina', calories: 208, protein: 24.6, carbs: 0, fat: 11.5 },
  { name: 'trucha', calories: 148, protein: 20.8, carbs: 0, fat: 6.6 },
  { name: 'dorada', calories: 96, protein: 19, carbs: 0, fat: 2 },
  { name: 'lubina', calories: 97, protein: 18.4, carbs: 0, fat: 2 },
  { name: 'tilapia', calories: 96, protein: 20.1, carbs: 0, fat: 1.7 },
  { name: 'caballa', calories: 205, protein: 19, carbs: 0, fat: 14 },
  { name: 'anchoa', calories: 131, protein: 20.4, carbs: 0, fat: 4.8 },
  { name: 'boquerón', calories: 131, protein: 20.4, carbs: 0, fat: 4.8 },
  { name: 'arenque', calories: 158, protein: 18, carbs: 0, fat: 9 },
  { name: 'halibut', calories: 111, protein: 22.5, carbs: 0, fat: 1.6 },
  { name: 'fletán', calories: 111, protein: 22.5, carbs: 0, fat: 1.6 },
  { name: 'lenguado', calories: 86, protein: 18.8, carbs: 0, fat: 1.2 },
  { name: 'rape', calories: 76, protein: 14.5, carbs: 0, fat: 1.5 },
  { name: 'pez espada', calories: 144, protein: 23.5, carbs: 0, fat: 4.5 },
  { name: 'emperador', calories: 144, protein: 23.5, carbs: 0, fat: 4.5 },
  { name: 'bonito', calories: 140, protein: 23, carbs: 0, fat: 5 },
  { name: 'abadejo', calories: 92, protein: 19, carbs: 0, fat: 1 },
  { name: 'fletán negro', calories: 186, protein: 14.4, carbs: 0, fat: 13.8 },
  { name: 'lubina rayada', calories: 124, protein: 20, carbs: 0, fat: 4 },
  { name: 'mero', calories: 92, protein: 19.4, carbs: 0, fat: 1 },
  { name: 'pargo', calories: 100, protein: 20.5, carbs: 0, fat: 1.5 },
  { name: 'besugo', calories: 103, protein: 18, carbs: 0, fat: 3 },
  { name: 'salmonete', calories: 117, protein: 19.4, carbs: 0, fat: 3.8 },
  { name: 'jurel', calories: 139, protein: 19.3, carbs: 0, fat: 6.3 },
  { name: 'chicharro', calories: 139, protein: 19.3, carbs: 0, fat: 6.3 },
  { name: 'rodaballo', calories: 95, protein: 16.1, carbs: 0, fat: 2.9 },
  { name: 'gallo', calories: 82, protein: 16, carbs: 0, fat: 1.5 },
  { name: 'corvina', calories: 105, protein: 20, carbs: 0, fat: 2.5 },
  { name: 'corvina negra', calories: 146, protein: 20, carbs: 0, fat: 7 },
  { name: 'pescadilla', calories: 82, protein: 17, carbs: 0, fat: 1.5 },
  { name: 'congrio', calories: 94, protein: 16, carbs: 0, fat: 3 },
  { name: 'anguila', calories: 184, protein: 18.4, carbs: 0, fat: 11.7 },
  { name: 'carpa', calories: 127, protein: 17.8, carbs: 0, fat: 5.6 },
  { name: 'bagre', calories: 105, protein: 18, carbs: 0, fat: 3 },
  { name: 'pez gato', calories: 105, protein: 18, carbs: 0, fat: 3 },
  { name: 'panga', calories: 92, protein: 15, carbs: 0, fat: 3 },
  { name: 'lucio', calories: 88, protein: 19, carbs: 0, fat: 0.7 },
  { name: 'esturión', calories: 135, protein: 20, carbs: 0, fat: 6 },
  { name: 'pez mantequilla', calories: 146, protein: 18, carbs: 0, fat: 8 },
  { name: 'pez roca', calories: 109, protein: 19, carbs: 0, fat: 3 },
  { name: 'pez león', calories: 95, protein: 19, carbs: 0, fat: 2 },
  { name: 'gamba', calories: 99, protein: 24, carbs: 0.2, fat: 0.3 },
  { name: 'langostino', calories: 99, protein: 24, carbs: 0.2, fat: 0.3 },
  { name: 'camarón', calories: 99, protein: 24, carbs: 0.2, fat: 0.3 },
  { name: 'cangrejo', calories: 87, protein: 18, carbs: 0, fat: 1.5 },
  { name: 'centollo', calories: 87, protein: 18, carbs: 0, fat: 1.5 },
  { name: 'bogavante', calories: 89, protein: 19, carbs: 0.5, fat: 0.9 },
  { name: 'langosta', calories: 89, protein: 19, carbs: 0.5, fat: 0.9 },
  { name: 'mejillón', calories: 86, protein: 12, carbs: 3.7, fat: 2.2 },
  { name: 'almeja', calories: 74, protein: 12.8, carbs: 2.6, fat: 1 },
  { name: 'berberecho', calories: 79, protein: 13, carbs: 3, fat: 1 },
  { name: 'ostra', calories: 68, protein: 7, carbs: 4, fat: 2.5 },
  { name: 'vieira', calories: 88, protein: 16, carbs: 3.2, fat: 0.8 },
  { name: 'pulpo', calories: 82, protein: 15, carbs: 2.2, fat: 1 },
  { name: 'calamar', calories: 92, protein: 15.6, carbs: 3.1, fat: 1.4 },
  { name: 'sepia', calories: 79, protein: 16, carbs: 0.8, fat: 0.7 },
  { name: 'jibia', calories: 79, protein: 16, carbs: 0.8, fat: 0.7 },
  { name: 'navaja', calories: 86, protein: 15, carbs: 2, fat: 1.5 },
  { name: 'percebe', calories: 66, protein: 13, carbs: 0, fat: 1.2 },
  { name: 'erizo de mar', calories: 120, protein: 13, carbs: 3, fat: 4 },
];

const fruitProfiles: CatalogProfile[] = [
  { name: 'manzana', calories: 52, protein: 0.3, carbs: 13.8, fat: 0.2 },
  { name: 'pera', calories: 57, protein: 0.4, carbs: 15.2, fat: 0.1 },
  { name: 'plátano', calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3 },
  { name: 'naranja', calories: 47, protein: 0.9, carbs: 11.8, fat: 0.1 },
  { name: 'mandarina', calories: 53, protein: 0.8, carbs: 13.3, fat: 0.3 },
  { name: 'limón', calories: 29, protein: 1.1, carbs: 9.3, fat: 0.3 },
  { name: 'lima', calories: 30, protein: 0.7, carbs: 10.5, fat: 0.2 },
  { name: 'pomelo', calories: 42, protein: 0.8, carbs: 10.7, fat: 0.1 },
  { name: 'uva', calories: 69, protein: 0.7, carbs: 18.1, fat: 0.2 },
  { name: 'fresa', calories: 32, protein: 0.7, carbs: 7.7, fat: 0.3 },
  { name: 'arándano', calories: 57, protein: 0.7, carbs: 14.5, fat: 0.3 },
  { name: 'frambuesa', calories: 52, protein: 1.2, carbs: 11.9, fat: 0.7 },
  { name: 'mora', calories: 43, protein: 1.4, carbs: 9.6, fat: 0.5 },
  { name: 'cereza', calories: 63, protein: 1.1, carbs: 16, fat: 0.2 },
  { name: 'melocotón', calories: 39, protein: 0.9, carbs: 9.5, fat: 0.3 },
  { name: 'nectarina', calories: 44, protein: 1.1, carbs: 10.6, fat: 0.3 },
  { name: 'albaricoque', calories: 48, protein: 1.4, carbs: 11.1, fat: 0.4 },
  { name: 'ciruela', calories: 46, protein: 0.7, carbs: 11.4, fat: 0.3 },
  { name: 'mango', calories: 60, protein: 0.8, carbs: 15, fat: 0.4 },
  { name: 'piña', calories: 50, protein: 0.5, carbs: 13.1, fat: 0.1 },
  { name: 'papaya', calories: 43, protein: 0.5, carbs: 10.8, fat: 0.3 },
  { name: 'sandía', calories: 30, protein: 0.6, carbs: 7.6, fat: 0.2 },
  { name: 'melón', calories: 34, protein: 0.8, carbs: 8.2, fat: 0.2 },
  { name: 'kiwi', calories: 61, protein: 1.1, carbs: 14.7, fat: 0.5 },
  { name: 'aguacate', calories: 160, protein: 2, carbs: 8.5, fat: 14.7 },
  { name: 'coco', calories: 354, protein: 3.3, carbs: 15.2, fat: 33.5 },
  { name: 'granada', calories: 83, protein: 1.7, carbs: 18.7, fat: 1.2 },
  { name: 'guayaba', calories: 68, protein: 2.6, carbs: 14.3, fat: 1 },
  { name: 'maracuyá', calories: 97, protein: 2.2, carbs: 23.4, fat: 0.7 },
  { name: 'fruta del dragón', calories: 57, protein: 0.4, carbs: 13, fat: 0.1 },
  { name: 'pitahaya', calories: 57, protein: 0.4, carbs: 13, fat: 0.1 },
  { name: 'lichi', calories: 66, protein: 0.8, carbs: 16.5, fat: 0.4 },
  { name: 'caqui', calories: 70, protein: 0.6, carbs: 18.6, fat: 0.2 },
  { name: 'higo', calories: 74, protein: 0.8, carbs: 19.2, fat: 0.3 },
  { name: 'dátil', calories: 282, protein: 2.5, carbs: 75, fat: 0.4 },
  { name: 'arándano rojo', calories: 46, protein: 0.4, carbs: 12.2, fat: 0.1 },
  { name: 'carambola', calories: 31, protein: 1, carbs: 6.7, fat: 0.3 },
  { name: 'guanábana', calories: 66, protein: 1, carbs: 16.8, fat: 0.3 },
  { name: 'tamarindo', calories: 239, protein: 2.8, carbs: 62.5, fat: 0.6 },
  { name: 'chirimoya', calories: 75, protein: 1.6, carbs: 17.7, fat: 0.7 },
  { name: 'membrillo', calories: 57, protein: 0.4, carbs: 15.3, fat: 0.1 },
  { name: 'níspero', calories: 47, protein: 0.4, carbs: 12.1, fat: 0.2 },
  { name: 'kumquat', calories: 71, protein: 1.9, carbs: 15.9, fat: 0.9 },
  { name: 'yaca', calories: 95, protein: 1.7, carbs: 23.3, fat: 0.6 },
  { name: 'jackfruit', calories: 95, protein: 1.7, carbs: 23.3, fat: 0.6 },
  { name: 'durián', calories: 147, protein: 1.5, carbs: 27.1, fat: 5.3 },
  { name: 'tuna de nopal', calories: 41, protein: 0.7, carbs: 9.6, fat: 0.5 },
  { name: 'plátano macho', calories: 122, protein: 1.3, carbs: 31.9, fat: 0.4 },
];

const vegetableProfiles: CatalogProfile[] = [
  { name: 'brócoli', calories: 34, protein: 2.8, carbs: 6.6, fat: 0.4 },
  { name: 'coliflor', calories: 25, protein: 1.9, carbs: 5, fat: 0.3 },
  { name: 'repollo', calories: 25, protein: 1.3, carbs: 5.8, fat: 0.1 },
  { name: 'col lombarda', calories: 31, protein: 1.4, carbs: 7.4, fat: 0.2 },
  { name: 'espinaca', calories: 23, protein: 2.9, carbs: 3.6, fat: 0.4 },
  { name: 'lechuga', calories: 15, protein: 1.4, carbs: 2.9, fat: 0.2 },
  { name: 'col rizada', calories: 49, protein: 4.3, carbs: 8.8, fat: 0.9 },
  { name: 'acelga', calories: 19, protein: 1.8, carbs: 3.7, fat: 0.2 },
  { name: 'berza', calories: 32, protein: 3, carbs: 5.4, fat: 0.6 },
  { name: 'col de bruselas', calories: 43, protein: 3.4, carbs: 9, fat: 0.3 },
  { name: 'tomate', calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2 },
  { name: 'pimiento', calories: 26, protein: 1, carbs: 6, fat: 0.3 },
  { name: 'pimiento morrón', calories: 26, protein: 1, carbs: 6, fat: 0.3 },
  { name: 'pimiento amarillo', calories: 27, protein: 1, carbs: 6.3, fat: 0.2 },
  { name: 'pepino', calories: 15, protein: 0.7, carbs: 3.6, fat: 0.1 },
  { name: 'calabacín', calories: 17, protein: 1.2, carbs: 3.1, fat: 0.3 },
  { name: 'berenjena', calories: 25, protein: 1, carbs: 5.9, fat: 0.2 },
  { name: 'pimiento rojo', calories: 31, protein: 1, carbs: 6, fat: 0.3 },
  { name: 'pimiento verde', calories: 20, protein: 0.9, carbs: 4.6, fat: 0.2 },
  { name: 'chile', calories: 40, protein: 1.9, carbs: 9, fat: 0.4 },
  { name: 'zanahoria', calories: 41, protein: 0.9, carbs: 9.6, fat: 0.2 },
  { name: 'patata', calories: 77, protein: 2, carbs: 17.5, fat: 0.1 },
  { name: 'boniato', calories: 86, protein: 1.6, carbs: 20.1, fat: 0.1 },
  { name: 'cebolla', calories: 40, protein: 1.1, carbs: 9.3, fat: 0.1 },
  { name: 'ajo', calories: 149, protein: 6.4, carbs: 33.1, fat: 0.5 },
  { name: 'puerro', calories: 61, protein: 1.5, carbs: 14.2, fat: 0.3 },
  { name: 'apio', calories: 14, protein: 0.7, carbs: 3, fat: 0.2 },
  { name: 'espárrago', calories: 20, protein: 2.2, carbs: 3.9, fat: 0.1 },
  { name: 'judía verde', calories: 31, protein: 1.8, carbs: 7, fat: 0.1 },
  { name: 'guisante', calories: 81, protein: 5.4, carbs: 14.5, fat: 0.4 },
  { name: 'maíz', calories: 86, protein: 3.3, carbs: 18.7, fat: 1.4 },
  { name: 'calabaza', calories: 26, protein: 1, carbs: 6.5, fat: 0.1 },
  { name: 'champiñón', calories: 22, protein: 3.1, carbs: 3.3, fat: 0.3 },
  { name: 'seta shiitake', calories: 34, protein: 2.2, carbs: 6.8, fat: 0.5 },
  { name: 'seta ostra', calories: 33, protein: 3.3, carbs: 6.1, fat: 0.4 },
  { name: 'rábano', calories: 16, protein: 0.7, carbs: 3.4, fat: 0.1 },
  { name: 'remolacha', calories: 43, protein: 1.6, carbs: 9.6, fat: 0.2 },
  { name: 'nabo', calories: 28, protein: 0.9, carbs: 6.4, fat: 0.1 },
  { name: 'chirivía', calories: 75, protein: 1.2, carbs: 18, fat: 0.3 },
  { name: 'alcachofa', calories: 47, protein: 3.3, carbs: 10.5, fat: 0.2 },
  { name: 'hinojo', calories: 31, protein: 1.2, carbs: 7.3, fat: 0.2 },
  { name: 'okra', calories: 33, protein: 1.9, carbs: 7.5, fat: 0.2 },
  { name: 'quingombó', calories: 33, protein: 1.9, carbs: 7.5, fat: 0.2 },
  { name: 'yuca', calories: 160, protein: 1.4, carbs: 38.1, fat: 0.3 },
  { name: 'mandioca', calories: 160, protein: 1.4, carbs: 38.1, fat: 0.3 },
  { name: 'taro', calories: 112, protein: 1.5, carbs: 26.5, fat: 0.2 },
  { name: 'ñame', calories: 118, protein: 1.5, carbs: 27.9, fat: 0.2 },
  { name: 'brotes de soja', calories: 30, protein: 3, carbs: 5.9, fat: 0.2 },
  { name: 'brotes de bambú', calories: 27, protein: 2.6, carbs: 5.2, fat: 0.3 },
  { name: 'berro', calories: 11, protein: 2.3, carbs: 1.3, fat: 0.1 },
  { name: 'rúcula', calories: 25, protein: 2.6, carbs: 3.7, fat: 0.7 },
  { name: 'endibia', calories: 17, protein: 1.3, carbs: 3.4, fat: 0.2 },
  { name: 'escarola', calories: 17, protein: 1.3, carbs: 3.4, fat: 0.2 },
  { name: 'coles', calories: 25, protein: 1.3, carbs: 5.8, fat: 0.1 },
  { name: 'acelga roja', calories: 19, protein: 1.8, carbs: 3.7, fat: 0.2 },
  { name: 'grelos', calories: 32, protein: 3, carbs: 5.4, fat: 0.6 },
  { name: 'cardo', calories: 17, protein: 0.7, carbs: 4, fat: 0.1 },
  { name: 'chayote', calories: 19, protein: 0.8, carbs: 4.5, fat: 0.1 },
  { name: 'jícama', calories: 38, protein: 0.7, carbs: 8.8, fat: 0.1 },
  { name: 'palmito', calories: 115, protein: 2.7, carbs: 25.6, fat: 0.2 },
  { name: 'loto', calories: 74, protein: 2.6, carbs: 17.2, fat: 0.1 },
  { name: 'nopal', calories: 16, protein: 1.3, carbs: 3.3, fat: 0.1 },
];

function makePreparedCatalogFood(profile: CatalogProfile, name: string, factor: number, extraFat = 0, extraCarbs = 0): NutritionFood {
  const protein = Math.round(profile.protein * factor * 10) / 10;
  const carbs = Math.round((profile.carbs * factor + extraCarbs) * 10) / 10;
  const fat = Math.round((profile.fat * factor + extraFat) * 10) / 10;
  return { name, calories: Math.round(protein * 4 + carbs * 4 + fat * 9), protein, carbs, fat };
}

const generatedFishFoods = fishProfiles.flatMap((profile) => [
  makePreparedCatalogFood(profile, `${profile.name} crudo`, 1),
  makePreparedCatalogFood(profile, `${profile.name} cocido`, 1.2),
  makePreparedCatalogFood(profile, `${profile.name} al horno`, 1.2),
  makePreparedCatalogFood(profile, `${profile.name} a la plancha`, 1.2),
  makePreparedCatalogFood(profile, `${profile.name} frito`, 1.12, 5),
  makePreparedCatalogFood(profile, `${profile.name} rebozado frito`, 1.05, 8, 12),
  makePreparedCatalogFood(profile, `${profile.name} ahumado`, 1.25),
  makePreparedCatalogFood(profile, `${profile.name} en conserva al natural`, 1.15),
  makePreparedCatalogFood(profile, `${profile.name} en conserva en aceite`, 1.15, 10),
]);

const generatedFruitFoods = fruitProfiles.flatMap((profile) => [
  makePreparedCatalogFood(profile, `${profile.name} crudo`, 1),
  makePreparedCatalogFood(profile, `${profile.name} cocido sin azúcar`, 0.95),
  makePreparedCatalogFood(profile, `${profile.name} deshidratado`, 3),
  makePreparedCatalogFood(profile, `Compota de ${profile.name} sin azúcar`, 0.8),
  makePreparedCatalogFood(profile, `Zumo de ${profile.name} natural`, 0.9),
]);

const generatedVegetableFoods = vegetableProfiles.flatMap((profile) => [
  makePreparedCatalogFood(profile, `${profile.name} crudo`, 1),
  makePreparedCatalogFood(profile, `${profile.name} cocido`, 1.15),
  makePreparedCatalogFood(profile, `${profile.name} al vapor`, 1.1),
  makePreparedCatalogFood(profile, `${profile.name} al horno`, 1.1),
  makePreparedCatalogFood(profile, `${profile.name} a la plancha`, 1.1),
  makePreparedCatalogFood(profile, `${profile.name} frito`, 1.05, 8),
  makePreparedCatalogFood(profile, `${profile.name} en conserva`, 1.05),
]);

for (const food of [...generatedFishFoods, ...generatedFruitFoods, ...generatedVegetableFoods]) {
  const name = normalizeFoodName(food.name);
  if (!existingCatalogNames.has(name)) {
    commonFoods.push(food);
    existingCatalogNames.add(name);
  }
}

// Every built-in food, including generated preparation variants, is ready with all ten micronutrients.
for (const food of commonFoods) food.micronutrients = estimatedMicronutrientsForFood(food);

function getHealthRating(name: string) {
  const food = normalizeFoodName(name);
  if (/^agua(?: mineral| con gas)?$/.test(food)) return { score: 10, reason: 'Agua sin calorías ni azúcares añadidos.' };
  if (/vino|cerveza|licor|sidra|vermut|sangria|tinto de verano/.test(food)) return { score: 2, reason: 'Bebida alcohólica: se recomienda limitar su consumo.' };
  if (/chuche|golosina|caramelo|refresco|coca|cola|powerade|gatorade|bebida energetica|monster|red bull/.test(food)) return { score: 2, reason: 'Producto azucarado o bebida dulce; mejor reservarlo para ocasiones puntuales.' };
  if (/chocolate negro/.test(food)) return { score: 5, reason: 'El cacao aporta algunos minerales, pero suele concentrar energía y grasas.' };
  if (/chocolate|galleta|pastel|helado|dulce/.test(food)) return { score: 3, reason: 'Dulce con alta densidad energética; conviene moderar la porción.' };
  if (/salsa|ketchup|catsup|mayonesa|mostaza|barbacoa|tabasco/.test(food)) return { score: 4, reason: 'Las salsas pueden aportar bastante sal, azúcar o grasa; depende de la receta.' };
  if (/fruta|manzana|pera|limon|naranja|fresa|mango|uva|platano|banana|papaya|melon|sandia|pina|durazno|melocoton|ciruela|verdura|brocoli|zanahoria|espinaca|lechuga|tomate|jitomate|pepino|cebolla|coliflor|ajo/.test(food)) return { score: 9, reason: 'Fruta o verdura: aporta fibra y micronutrientes.' };
  if (/lenteja|frijol|garbanzo|legumbre|soya|soja/.test(food)) return { score: 9, reason: 'Legumbre: aporta fibra y proteína vegetal.' };
  if (/salmon|atun|pescado|camaron|gamba|merluza|bacalao|sardina|trucha/.test(food)) return { score: 8, reason: 'Pescado o marisco: buena fuente de proteína.' };
  if (/pollo|pavo|pechuga/.test(food)) return { score: 8, reason: 'Proteína magra, especialmente si se cocina con poca grasa.' };
  if (/avena|integral|quinoa|arroz integral|pan integral/.test(food)) return { score: 8, reason: 'Cereal integral: suele aportar más fibra que su versión refinada.' };
  if (/huevo|leche|queso|yogur|yogurt/.test(food)) return { score: 7, reason: 'Alimento nutritivo; la composición cambia según el tipo y la preparación.' };
  if (/pasta|macarron|espaguet|codito|arroz|pan|tortilla|papa|patata|batata/.test(food)) return { score: 6, reason: 'Fuente de energía; la valoración depende de la variedad y del acompañamiento.' };
  return { score: 6, reason: 'Valoración general. La ficha no incluye siempre fibra, azúcares ni sodio.' };
}
const englishSearchTerms: Record<string, string> = {
  limon: 'lemon', pera: 'pear', batata: 'sweet potato', camote: 'sweet potato',
  papa: 'potato', patata: 'potato', naranja: 'orange', fresa: 'strawberry', frutilla: 'strawberry',
  pina: 'pineapple', mango: 'mango', papaya: 'papaya', sandia: 'watermelon', melon: 'melon',
  uva: 'grape', uvas: 'grapes', durazno: 'peach', melocoton: 'peach', ciruela: 'plum',
  tomate: 'tomato', jitomate: 'tomato', cebolla: 'onion', zanahoria: 'carrot', pepino: 'cucumber',
  lechuga: 'lettuce', espinaca: 'spinach', brocoli: 'broccoli', coliflor: 'cauliflower',
  ajo: 'garlic', maiz: 'corn', elote: 'corn', arroz: 'rice', frijol: 'beans', frijoles: 'beans',
  lenteja: 'lentils', lentejas: 'lentils', garbanzo: 'chickpeas', pollo: 'chicken', pavo: 'turkey',
  cerdo: 'pork', res: 'beef', vacuno: 'beef', ternera: 'veal', cordero: 'lamb', carne: 'beef', carnes: 'beef',
  huevo: 'egg', leche: 'milk', queso: 'cheese', yogur: 'yogurt', yogurt: 'yogurt', salmon: 'salmon', atun: 'tuna',
  pescado: 'fish', pescados: 'fish', marisco: 'seafood', mariscos: 'seafood', merluza: 'hake', bacalao: 'cod',
  sardina: 'sardines', sardinas: 'sardines', trucha: 'trout', dorada: 'sea bream', lubina: 'sea bass',
  gamba: 'shrimp', gambas: 'shrimp', langostino: 'prawns', langostinos: 'prawns', pulpo: 'octopus', calamar: 'squid', camaron: 'shrimp',
  tortilla: 'corn tortilla', pan: 'bread', pasta: 'pasta', macarron: 'macaroni', macarrones: 'macaroni',
  codito: 'macaroni', coditos: 'macaroni', espagueti: 'spaghetti', espaguetis: 'spaghetti',
  spaghetti: 'spaghetti', spaghettini: 'spaghettini', quinoa: 'quinoa', avena: 'oats',
  chocolate: 'chocolate', chuches: 'candy', chuche: 'candy', golosinas: 'candy',
  golosina: 'candy', dulce: 'candy', dulces: 'candy', caramelo: 'candy', caramelos: 'candy',
  bebida: 'beverage', bebidas: 'beverage', refresco: 'soft drink', refrescos: 'soft drink',
  gaseosa: 'soft drink', cola: 'cola', zumo: 'juice', jugo: 'juice', cafe: 'coffee', te: 'tea',
  cerveza: 'beer', vino: 'wine', energetica: 'energy drink', isotonic: 'sports drink',
  salsa: 'sauce', salsas: 'sauce', ketchup: 'ketchup', catsup: 'ketchup', mayonesa: 'mayonnaise',
  mahonesa: 'mayonnaise', mostaza: 'mustard', barbacoa: 'barbecue sauce',
  'salsa barbacoa': 'barbecue sauce', 'salsa de soja': 'soy sauce', soya: 'soy sauce',
  tabasco: 'hot sauce', 'salsa picante': 'hot sauce', 'salsa cesar': 'caesar salad dressing',
  'salsa ranchera': 'ranch dressing', 'coca cola': 'Coca-Cola', cocacola: 'Coca-Cola',
  powerade: 'Powerade', gatorade: 'Gatorade', pepsi: 'Pepsi', fanta: 'Fanta', sprite: 'Sprite',
  cervezas: 'beer', 'cerveza sin alcohol': 'non alcoholic beer', 'cervezas sin alcohol': 'non alcoholic beer',
  vinos: 'wine', 'vino tinto': 'red wine', 'vino blanco': 'white wine', 'vino rosado': 'rose wine',
  cava: 'sparkling wine', espumoso: 'sparkling wine', sidra: 'cider', sangria: 'sangria',
  'tinto de verano': 'wine based drink', vermut: 'vermouth', vermouth: 'vermouth', licor: 'liqueur',
  licores: 'liqueur', tonica: 'tonic water', bitter: 'bitter soda', horchata: 'horchata',
  batido: 'milkshake', batidos: 'milkshake', limonada: 'lemonade',
  steinburg: 'Steinburg', falke: 'Falke', mahou: 'Mahou', heineken: 'Heineken',
  'estrella galicia': 'Estrella Galicia', 'san miguel': 'San Miguel', 'el aguila': 'El Aguila',
  'voll-damm': 'Voll-Damm', '1897': '1897', spieler: 'Spieler', desperados: 'Desperados',
  corona: 'Corona', paulaner: 'Paulaner', alhambra: 'Alhambra',
  brutus: 'Brutus', xibeca: 'Xibeca', amstel: 'Amstel', cruzcampo: 'Cruzcampo',
  'cason historico': 'Cason Historico', 'hacienda zargon': 'Hacienda Zargon',
  'don simon': 'Don Simon', fidencio: 'Fidencio', 'dominio de borgia': 'Dominio de Borgia',
  hacendado: 'Hacendado', aquarius: 'Aquarius', 'iso drink': 'Iso drink', 'iso on': 'Iso On',
  'fuze tea': 'Fuze Tea', nestea: 'Nestea', 'red bull': 'Red Bull', monster: 'Monster',
  'sunny delight': 'Sunny Delight',
};

export default function HomeScreen() {
  const [pullRefreshKey, setPullRefreshKey] = useState(0);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [editingMealId, setEditingMealId] = useState<string | null>(null);
  const [copySourceDay, setCopySourceDay] = useState('');
  const [copyMealError, setCopyMealError] = useState('');
  const [showCopyMealPrompt, setShowCopyMealPrompt] = useState(false);
  const [newDishIngredient, setNewDishIngredient] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<MealCategory>('Comida');
  const recipeLibrary = useMemo(() => generateRecipeLibrary(), []);
  const [selectedRecipeDetail, setSelectedRecipeDetail] = useState<(typeof recipeLibrary)[number] | null>(null);
  const [recipeToLog, setRecipeToLog] = useState<(typeof recipeLibrary)[number] | null>(null);
  const [recipeLogGrams, setRecipeLogGrams] = useState('');
  const [recipeLogError, setRecipeLogError] = useState('');
  const [recipeLogSaving, setRecipeLogSaving] = useState(false);
  const [recipeLogMode, setRecipeLogMode] = useState(false);
  const [recipeNutritionPage, setRecipeNutritionPage] = useState(0);
  const [recipeNutritionWidth, setRecipeNutritionWidth] = useState(0);
  const recipeNutritionPagerRef = useRef<ScrollViewInstance | null>(null);
  const recipeNutritionTouchStart = useRef<{ x: number; y: number } | null>(null);
  const fontsLoaded = useNutraFonts();
  const [mealHistory, setMealHistory] = useState<Record<string, Meal[]>>({});
  const [selectedDate, setSelectedDate] = useState(localDayKey());
  const [calendarCursor, setCalendarCursor] = useState(() => new Date());
  const [water, setWater] = useState(0);
  const [waterHistory, setWaterHistory] = useState<Record<string, number>>({});
  const [waterSoundEnabled, setWaterSoundEnabled] = useState(true);
  const [waterAnimations, setWaterAnimations] = useState(() => Array.from({ length: 10 }, () => new Animated.Value(2)));
  const waterFillSound = useAudioPlayer(require('../../assets/audio/water-fill.mp3'));
  const waterSoundTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waterSoundStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [metricsPageWidth, setMetricsPageWidth] = useState(0);
  const [metricsPageIndex, setMetricsPageIndex] = useState(0);
  const [metricsPagerKey, setMetricsPagerKey] = useState(0);
  const [metricsPageHeights, setMetricsPageHeights] = useState<number[]>([]);
  const metricsPagerRef = useRef<ScrollViewInstance | null>(null);
  const metricsNeedsInitialReset = useRef(true);
  const metricsPageIndexRef = useRef(0);
  const metricsTouchStart = useRef<{ x: number; y: number; page: number } | null>(null);
  const [metricsScrollX] = useState(() => new Animated.Value(0));
  const [weekSlide] = useState(() => new Animated.Value(0));
  const [weekDayScales] = useState(() => Array.from({ length: 7 }, () => new Animated.Value(1)));
  const [mealTabScales] = useState(() => mealCategories.map(() => new Animated.Value(1)));
  const [checkIns, setCheckIns] = useState<string[]>([]);
  const [bestStreak, setBestStreak] = useState(0);
  const [lastMealIgnitionDay, setLastMealIgnitionDay] = useState<string | undefined>();
  const [currentDay, setCurrentDay] = useState(localDayKey());
  const [storageReady, setStorageReady] = useState(false);
  const currentDayRef = useRef(currentDay);
  const [savedRecipeFoods, setSavedRecipeFoods] = useState<NutritionFood[]>([]);
  const [insulinProfile, setInsulinProfile] = useState<InsulinProfile | null>(null);
  const [macroGoals, setMacroGoals] = useState<MacroGoals>(defaultMacroGoals); const [microTargets, setMicroTargets] = useState<Record<MicronutrientKey, number>>(fallbackMicroTargets);
  const [dietaryPattern, setDietaryPattern] = useState<DietaryPattern>('omnivore');
  const recipesForDiet = useMemo(() => recipeLibrary.filter((recipe) => recipeFitsDiet(recipe, dietaryPattern)), [dietaryPattern, recipeLibrary]);
  const savedRecipeCards = useMemo(() => savedRecipeFoods.filter((food) => food.mealSlot).map((food) => {
    const servingGrams = food.recipeServingGrams || 300;
    const scale = servingGrams / 100;
    return { id: `saved-${food.name}`, name: food.name, ingredients: food.searchTerms || '', instructions: '', mealSlot: food.mealSlot as MealSlot, servingGrams, calories: Math.round(food.calories * scale), protein: Math.round(food.protein * scale), carbs: Math.round(food.carbs * scale), fat: Math.round(food.fat * scale), micros: Object.fromEntries(Object.entries(food.micronutrients || {}).filter(([, amount]) => typeof amount === 'number').map(([key, amount]) => [key, Number(amount) * scale])), author: 'Tú', image: food.image };
  }).filter((recipe) => recipeFitsDiet(recipe, dietaryPattern)), [dietaryPattern, savedRecipeFoods]);
  const todayRecipeLibrary = useMemo(() => [...recipesForDiet, ...savedRecipeCards], [recipesForDiet, savedRecipeCards]);
  const loggedMealSlots = new Set(meals.map((meal) => meal.category));
  const lastLoggedSlotIndex = mealCategories.reduce((lastIndex, { name }, index) => loggedMealSlots.has(name) ? index : lastIndex, -1);
  const proposedMealSlots = mealCategories
    .filter(({ name }, index) => !loggedMealSlots.has(name) && (lastLoggedSlotIndex < 0 || index > lastLoggedSlotIndex))
    .map(({ name }) => name as MealSlot);
  const loggedMealTotals = meals.reduce((sum, meal) => ({
    calories: sum.calories + meal.calories, protein: sum.protein + meal.protein, carbs: sum.carbs + meal.carbs, fat: sum.fat + meal.fat,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  const loggedMicroTotals = meals.reduce((sum, meal) => {
    (Object.keys(microTargets) as MicronutrientKey[]).forEach((key) => {
      const amount = getMealMicronutrients(meal)[key];
      if (typeof amount === 'number') sum[key] = (sum[key] || 0) + amount;
    });
    return sum;
  }, {} as Partial<Record<MicronutrientKey, number>>);
  const usedRecipeNames = useMemo(() => new Set(meals.map((meal) => normalizeFoodName(meal.name))), [meals]);
  const dailyRecipePlan = useMemo(() => {
    const best = {} as Partial<Record<MealSlot, (typeof todayRecipeLibrary)[number]>>;
    const options = proposedMealSlots.map((slot) => {
      return todayRecipeLibrary.filter((recipe) => recipe.mealSlot === slot && !usedRecipeNames.has(normalizeFoodName(recipe.name))).sort((a, b) => a.id.localeCompare(b.id));
    });
    if (!options.length || options.some((items) => !items.length)) return best;
    let bestScore = Number.POSITIVE_INFINITY;
    const chosen: (typeof todayRecipeLibrary)[number][] = [];
    const totals = { ...loggedMealTotals };
    const search = (index: number) => {
      if (index === options.length) {
        let microScore = 0;
        (Object.keys(microTargets) as MicronutrientKey[]).forEach((key) => {
          const amounts = chosen.map((recipe) => recipe.micros?.[key]).filter((amount): amount is number => typeof amount === 'number');
          const loggedAmount = loggedMicroTotals[key];
          if (!amounts.length && loggedAmount === undefined) return;
          const available = (loggedAmount || 0) + amounts.reduce((sum, amount) => sum + amount, 0);
          microScore += Math.max(0, 1 - available / microTargets[key]) ** 2;
        });
        const score = ((totals.calories - macroGoals.calories) / Math.max(macroGoals.calories, 1)) ** 2
          + 1.5 * ((totals.protein - macroGoals.protein) / Math.max(macroGoals.protein, 1)) ** 2
          + 0.8 * ((totals.carbs - macroGoals.carbs) / Math.max(macroGoals.carbs, 1)) ** 2
          + 0.8 * ((totals.fat - macroGoals.fat) / Math.max(macroGoals.fat, 1)) ** 2
          + 0.12 * microScore;
        if (score < bestScore) {
          bestScore = score;
          proposedMealSlots.forEach((slot, slotIndex) => { best[slot] = chosen[slotIndex]; });
        }
        return;
      }
      for (const recipe of options[index]) {
        chosen[index] = recipe;
        totals.calories += recipe.calories; totals.protein += recipe.protein; totals.carbs += recipe.carbs; totals.fat += recipe.fat;
        search(index + 1);
        totals.calories -= recipe.calories; totals.protein -= recipe.protein; totals.carbs -= recipe.carbs; totals.fat -= recipe.fat;
      }
    };
    search(0);
    return best;
  }, [loggedMealTotals, loggedMicroTotals, macroGoals, proposedMealSlots, todayRecipeLibrary, usedRecipeNames]);
  const dailyPlanTotals = mealCategories.reduce((totals, category) => {
    const recipe = dailyRecipePlan[category.name as MealSlot];
    return recipe ? { calories: totals.calories + recipe.calories, protein: totals.protein + recipe.protein, carbs: totals.carbs + recipe.carbs, fat: totals.fat + recipe.fat } : totals;
  }, { ...loggedMealTotals });
  const dailyPlanMicroTotals = mealCategories.reduce((sum, category) => {
    const micros = dailyRecipePlan[category.name as MealSlot]?.micros;
    (Object.keys(microTargets) as MicronutrientKey[]).forEach((key) => {
      const amount = micros?.[key];
      if (typeof amount === 'number') sum[key] = (sum[key] || 0) + amount;
    });
    return sum;
  }, { ...loggedMicroTotals });
  const selectedPlanRecipe = proposedMealSlots.includes(selectedCategory) ? dailyRecipePlan[selectedCategory as MealSlot] : undefined;
  const dailyPlanMicroCoverage = (Object.keys(microTargets) as MicronutrientKey[])
    .filter((key) => (dailyPlanMicroTotals[key] || 0) >= microTargets[key] * 0.8).length;
  useFocusEffect(useCallback(() => {
    metricsNeedsInitialReset.current = true;
    metricsPageIndexRef.current = 0;
    setMetricsPageIndex(0);
    metricsScrollX.setValue(0);
    setMetricsPagerKey((key) => key + 1);
  }, [metricsScrollX]));
  useFocusEffect(useCallback(() => {
    let active = true;
    async function loadWaterSoundPreference() {
      try {
        const path = getNutraFilePath('nutra-profile.json');
        if (!path || !(await FileSystem.getInfoAsync(path)).exists) { if (active) { setInsulinProfile(null); setMacroGoals(defaultMacroGoals); setMicroTargets(fallbackMicroTargets); } return; }
        const profile = JSON.parse(await FileSystem.readAsStringAsync(path)) as InsulinProfile & { waterSoundEnabled?: boolean; macroGoals?: Partial<MacroGoals> };
        if (active) {
          setWaterSoundEnabled(profile.waterSoundEnabled !== false); setInsulinProfile(profile); setDietaryPattern(profile.dietaryPattern || 'omnivore'); setMicroTargets(micronutrientTargetsFor(profile.age, profile.biologicalSex));
          setMacroGoals({ calories: Number(profile.macroGoals?.calories) > 0 ? Number(profile.macroGoals?.calories) : defaultMacroGoals.calories, protein: Number(profile.macroGoals?.protein) > 0 ? Number(profile.macroGoals?.protein) : defaultMacroGoals.protein, fat: Number(profile.macroGoals?.fat) > 0 ? Number(profile.macroGoals?.fat) : defaultMacroGoals.fat, carbs: Number(profile.macroGoals?.carbs) > 0 ? Number(profile.macroGoals?.carbs) : defaultMacroGoals.carbs });
        }
      } catch {
        if (active) { setWaterSoundEnabled(true); setInsulinProfile(null); setMacroGoals(defaultMacroGoals); setMicroTargets(fallbackMicroTargets); setDietaryPattern('omnivore'); }
      }
    }
    void loadWaterSoundPreference();
    return () => { active = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));
  useFocusEffect(useCallback(() => {
    let active = true;
    async function loadSavedRecipes() {
      try {
        const path = getNutraFilePath('nutra-recipes.json');
        if (!path || !(await FileSystem.getInfoAsync(path)).exists) { if (active) setSavedRecipeFoods([]); return; }
        const stored = JSON.parse(await FileSystem.readAsStringAsync(path)) as { name?: string; ingredients?: string; ingredientParts?: { name: string; grams: number }[]; calories?: number; protein?: number; carbs?: number; fat?: number; micros?: Micronutrients; mealSlot?: MealCategory; image?: string; mine?: boolean }[];
        const foods = stored.filter((recipe) => recipe.mine && recipe.name).map((recipe): NutritionFood | null => {
          const parts = recipe.ingredientParts || [];
          const totalGrams = parts.reduce((sum, part) => sum + (Number(part.grams) || 0), 0);
          const servingGrams = totalGrams || 100;
          const factor = 100 / servingGrams;
          return { name: recipe.name!, calories: (recipe.calories || 0) * factor, protein: (recipe.protein || 0) * factor, carbs: (recipe.carbs || 0) * factor, fat: (recipe.fat || 0) * factor,
            micronutrients: recipe.micros ? scaleMicronutrients(recipe.micros, factor) : commonMicronutrientsForFood(recipe.name!),
            ...(parts.length ? { ingredients: parts.map((part) => ({ name: part.name, grams: part.grams, inferred: false })) } : {}), searchTerms: recipe.ingredients || '', recipeServingGrams: servingGrams, mealSlot: recipe.mealSlot || 'Comida', image: recipe.image };
        }).filter((food): food is NutritionFood => food !== null);
        if (active) setSavedRecipeFoods(foods);
      } catch { if (active) setSavedRecipeFoods([]); }
    }
    void loadSavedRecipes();
    return () => { active = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));
  const metricsPageStep = Math.max(metricsPageWidth, 1);
  const baseMetricsHeight = metricsPageHeights[0] || 210;
  const metricsAnimatedHeight = metricsScrollX.interpolate({
    inputRange: [0, metricsPageStep, metricsPageStep * 2, metricsPageStep * 3],
    outputRange: [baseMetricsHeight, metricsPageHeights[1] || baseMetricsHeight, metricsPageHeights[2] || metricsPageHeights[1] || baseMetricsHeight, metricsPageHeights[3] || metricsPageHeights[2] || baseMetricsHeight],
    extrapolate: 'clamp',
  });
  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
    return () => {
      if (waterSoundTimer.current) clearTimeout(waterSoundTimer.current);
      if (waterSoundStopTimer.current) clearTimeout(waterSoundStopTimer.current);
    };
  }, []);
  const checkInsRef = useRef<string[]>([]);
  const [showMealForm, setShowMealForm] = useState(false);
  const [selectedMealDetail, setSelectedMealDetail] = useState<Meal | null>(null);
  const [detailGrams, setDetailGrams] = useState('');
  const [detailWeightError, setDetailWeightError] = useState('');
  const [ingredientDetailMeal, setIngredientDetailMeal] = useState<Meal | null>(null);
  const [ingredientDetailItems, setIngredientDetailItems] = useState<{ name: string; grams: number; inferred: boolean }[]>([]);
  const [ingredientDetailLoading, setIngredientDetailLoading] = useState(false);
  const [ingredientDetailError, setIngredientDetailError] = useState('');
  const [searchMode, setSearchMode] = useState<'nombre' | 'codigo' | 'plato' | 'ia'>('nombre');
  const [dishDescription, setDishDescription] = useState('');
  const [dishPhoto, setDishPhoto] = useState<{ uri: string; base64: string; mimeType: string } | null>(null);
  const [dishIngredients, setDishIngredients] = useState<DishIngredient[]>([]);
  const [dishRecommendation, setDishRecommendation] = useState('');
  const [dishUnrecognized, setDishUnrecognized] = useState<string[]>([]);
  const [foodQuery, setFoodQuery] = useState('');
  const [barcode, setBarcode] = useState('');
  const [grams, setGrams] = useState('100');
  const [selectedFood, setSelectedFood] = useState<NutritionFood | null>(null);
  const [catalogResults, setCatalogResults] = useState<NutritionFood[]>([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchOn, setTorchOn] = useState(false);
  const scanHandled = useRef(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const selectCalendarDate = useCallback((dayKey: string) => {
    setSelectedDate(dayKey);
    setCalendarCursor(new Date(`${dayKey}T12:00:00`));
    setMeals(mealHistory[dayKey] || []);
    setWater(waterHistory[dayKey] ?? 0);
  }, [mealHistory, waterHistory]);

  const moveCalendar = useCallback((direction: -1 | 1) => {
    const selected = new Date(`${selectedDate}T12:00:00`);
    selected.setDate(selected.getDate() + direction * 7);
    selectCalendarDate(localDayKey(selected));
  }, [selectedDate, selectCalendarDate]);

  const weekSwipeResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 16 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.25,
    onPanResponderGrant: () => weekSlide.setValue(0),
    onPanResponderMove: (_event, gesture) => weekSlide.setValue(gesture.dx),
    onPanResponderRelease: (_event, gesture) => {
      if (Math.abs(gesture.dx) < 48) {
        Animated.spring(weekSlide, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 5 }).start();
        return;
      }
      const direction = gesture.dx < 0 ? -1 : 1;
      Animated.timing(weekSlide, { toValue: direction * 420, duration: 145, useNativeDriver: true }).start(({ finished }) => {
        if (!finished) return;
        moveCalendar(direction < 0 ? 1 : -1);
        weekSlide.setValue(-direction * 420);
        Animated.spring(weekSlide, { toValue: 0, useNativeDriver: true, speed: 16, bounciness: 4 }).start();
      });
    },
    onPanResponderTerminate: () => Animated.spring(weekSlide, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 5 }).start(),
  }), [moveCalendar, weekSlide]);

  function toggleWaterGlass(index: number) {
    const currentCount = Math.round(water / 0.25);
    const nextWater = (currentCount === index + 1 ? index : index + 1) * 0.25;
    if (index === currentCount) {
      if (index >= waterAnimations.length) {
        setWaterAnimations((current) => [...current, ...Array.from({ length: index + 1 - current.length }, () => new Animated.Value(2))]);
      }
      if (waterSoundEnabled) {
        if (waterSoundTimer.current) clearTimeout(waterSoundTimer.current);
        if (waterSoundStopTimer.current) clearTimeout(waterSoundStopTimer.current);
        waterSoundTimer.current = setTimeout(() => {
          void (async () => {
            try {
              await waterFillSound.seekTo(0);
              waterFillSound.play();
              waterSoundStopTimer.current = setTimeout(() => waterFillSound.pause(), 2000);
            } catch {
              // Audio playback is optional; the water logging must still work if audio is unavailable.
            }
          })();
        }, index * 24);
      }
    }
    setWater(nextWater);
    setWaterHistory((history) => ({ ...history, [selectedDate]: nextWater }));
  }

  function copyMealsFromDay(sourceDayArg?: string) {
    const sourceDay = (sourceDayArg || copySourceDay).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDay)) { setCopyMealError('Selecciona una fecha válida.'); return; }
    if (sourceDay === selectedDate) { setCopyMealError('Elige un día distinto al que estás viendo.'); return; }
    const sourceMeals = (mealHistory[sourceDay] || []).filter((meal) => meal.category === selectedCategory);
    if (!sourceMeals.length) { setCopySourceDay(sourceDay); setCopyMealError(`No hay comidas de ${selectedCategory.toLowerCase()} guardadas ese día.`); return; }
    const copied = sourceMeals.map((meal) => ({ ...meal, id: `${Date.now()}-${Math.random()}`, ingredients: meal.ingredients?.map((item) => ({ ...item })) }));
    const next = [...meals, ...copied];
    setMeals(next);
    setMealHistory((history) => ({ ...history, [selectedDate]: next }));
    setShowCopyMealPrompt(false);
    setCopySourceDay('');
    setCopyMealError('');
  }

  function removeMeal(mealId: string) {
    const nextMeals = meals.filter((meal) => meal.id !== mealId);
    setMeals(nextMeals);
    setMealHistory((history) => ({ ...history, [selectedDate]: nextMeals }));
  }

  function saveDetailWeight() {
    if (!selectedMealDetail) return;
    const amount = Number(detailGrams.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000) { setDetailWeightError('Introduce un peso entre 1 y 10.000 gramos.'); return; }
    const previous = Math.max(1, selectedMealDetail.grams);
    const factor = amount / previous;
    const updatedMeal: Meal = {
      ...selectedMealDetail, grams: amount,
      calories: selectedMealDetail.calories * factor,
      protein: selectedMealDetail.protein * factor,
      carbs: selectedMealDetail.carbs * factor,
      fat: selectedMealDetail.fat * factor,
      micronutrients: scaleMicronutrients(selectedMealDetail.micronutrients, factor),
      ingredients: selectedMealDetail.ingredients?.map((ingredient) => ({ ...ingredient, grams: ingredient.grams * factor })),
    };
    const nextMeals = meals.map((meal) => meal.id === updatedMeal.id ? updatedMeal : meal);
    setMeals(nextMeals);
    setMealHistory((history) => ({ ...history, [selectedDate]: nextMeals }));
    setSelectedMealDetail(updatedMeal);
    setDetailGrams(String(amount));
    setDetailWeightError('');
  }

  async function showMealIngredients(meal: Meal) {
    const mealDay = selectedDate;
    setIngredientDetailMeal(meal);
    setIngredientDetailError('');
    setIngredientDetailItems(meal.ingredients ?? []);
    if (meal.ingredients?.length) return;

    setIngredientDetailLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('analyze-dish', {
        body: { description: meal.name },
      });
      if (error) throw new Error(data?.error || error.message || 'No se pudo analizar el plato.');
      if (!data) throw new Error('Supabase no devolvió el análisis.');
      if (!Array.isArray(data.ingredients) || !data.ingredients.length) throw new Error('No se encontraron ingredientes para este plato.');
      const ingredients = data.ingredients.slice(0, 20).map((item: AiDishIngredient) => ({
        name: String(item.name || 'Ingrediente'),
        grams: Math.max(1, Number(item.grams) || 100),
        inferred: Boolean(item.inferred),
      }));
      setIngredientDetailItems(ingredients);
      const cachedMeal = { ...meal, ingredients };
      setIngredientDetailMeal(cachedMeal);
      setMeals((current) => current.map((item) => item.id === meal.id ? cachedMeal : item));
      setMealHistory((history) => ({
        ...history,
        [mealDay]: (history[mealDay] ?? meals).map((item) => item.id === meal.id ? cachedMeal : item),
      }));
    } catch (error) {
      setIngredientDetailError(error instanceof Error ? error.message : 'No se pudo obtener el desglose del plato.');
    } finally {
      setIngredientDetailLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function loadSavedData() {
      // Resolve the authenticated account before choosing its local data directory.
      // Otherwise the first render can read the legacy shared file and inherit another user's streak.
      await restoreLocalAccountSession().catch(() => null);
      if (cancelled) return;
      const today = localDayKey();
      let saved: SavedNutraData | null = null;
      const path = getNutraFilePath('nutra-data.json');

      try {
        if (path && (await FileSystem.getInfoAsync(path)).exists) {
          saved = JSON.parse(await FileSystem.readAsStringAsync(path)) as SavedNutraData;
        }
      } catch {
        saved = null;
      }

      const days = new Set(Array.isArray(saved?.checkIns) ? saved.checkIns : []);
      days.add(today);
      const nextCheckIns = [...days].sort().slice(-370);
      const streak = countCurrentStreak(nextCheckIns);
      const record = Math.max(Number(saved?.bestStreak) || 0, streak);
      if (cancelled) return;

      const savedHistory = Object.fromEntries(
        Object.entries(saved?.mealHistory || {}).map(([day, dayMeals]) => [day, dayMeals.map(addMissingCommonMicronutrients)])
      ) as Record<string, Meal[]>;
      if (saved?.day && Array.isArray(saved.meals) && !savedHistory[saved.day]) savedHistory[saved.day] = saved.meals.map(addMissingCommonMicronutrients);
      const savedWaterHistory = { ...(saved?.waterHistory || {}) };
      if (saved?.day && saved.water != null && savedWaterHistory[saved.day] == null) savedWaterHistory[saved.day] = Number(saved.water) || 0;
      const todayMeals = saved?.day === today && Array.isArray(saved.meals)
        ? saved.meals.map(addMissingCommonMicronutrients)
        : Array.isArray(savedHistory[today]) ? savedHistory[today] : [];
      savedHistory[today] = todayMeals;
      currentDayRef.current = today;
      checkInsRef.current = nextCheckIns;
      setCurrentDay(today);
      setMeals(todayMeals);
      setMealHistory(savedHistory);
      setSelectedDate(today);
      setCalendarCursor(new Date(`${today}T12:00:00`));
      setWaterHistory(savedWaterHistory);
      setWater(savedWaterHistory[today] ?? 0);
      setCheckIns(nextCheckIns);
      setBestStreak(record);
      setLastMealIgnitionDay(saved?.lastMealIgnitionDay);
      setStorageReady(true);
    }

    void loadSavedData();
    return () => { cancelled = true; };
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      try {
        await restoreLocalAccountSession().catch(() => null);
        if (!active) return;
        const path = getNutraFilePath('nutra-data.json');
        if (!path || !(await FileSystem.getInfoAsync(path)).exists) return;
        const saved = JSON.parse(await FileSystem.readAsStringAsync(path)) as SavedNutraData;
        if (!active) return;
        const history = Object.fromEntries(Object.entries(saved.mealHistory || {}).map(([day, entries]) => [day, entries.map(addMissingCommonMicronutrients)])) as Record<string, Meal[]>;
        const today = localDayKey();
        const todayMeals = Array.isArray(history[today]) ? history[today] : saved.day === today && Array.isArray(saved.meals) ? saved.meals.map(addMissingCommonMicronutrients) : [];
        history[today] = todayMeals;
        setMeals(todayMeals);
        setMealHistory(history);
        setSelectedDate(today);
        setCurrentDay(today);
        setWaterHistory(saved.waterHistory || {});
        setWater(Number(saved.waterHistory?.[today] ?? saved.water) || 0);
      } catch { /* Keep the in-memory diary if the local file cannot be read. */ }
    })();
    return () => { active = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));

  useEffect(() => {
    if (!storageReady) return;
    const path = getNutraFilePath('nutra-data.json');
    if (!path) return;
    const saved: SavedNutraData = {
      day: currentDay,
      meals: mealHistory[currentDay] || (selectedDate === currentDay ? meals : []),
      mealHistory,
      selectedDate,
      water: waterHistory[currentDay] ?? 0,
      waterHistory,
      checkIns,
      bestStreak,
      lastMealIgnitionDay,
    };
    void writeNutraFile(path, JSON.stringify(saved)).catch(() => {});
  }, [bestStreak, checkIns, currentDay, lastMealIgnitionDay, mealHistory, meals, selectedDate, storageReady, waterHistory]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const today = localDayKey();
      if (state !== 'active' || !storageReady || currentDayRef.current === today) return;

      currentDayRef.current = today;
      const days = new Set(checkInsRef.current);
      days.add(today);
      const nextCheckIns = [...days].sort().slice(-370);
      const streak = countCurrentStreak(nextCheckIns);
      checkInsRef.current = nextCheckIns;
      setCurrentDay(today);
      setSelectedDate(today);
      setCalendarCursor(new Date(`${today}T12:00:00`));
      setMeals(mealHistory[today] || []);
      setWater(waterHistory[today] ?? 0);
      setCheckIns(nextCheckIns);
      setBestStreak((record) => Math.max(record, streak));
    });
    return () => subscription.remove();
  }, [mealHistory, storageReady, waterHistory]);

  const totals = meals.reduce(
    (sum, meal) => ({
      calories: sum.calories + meal.calories,
      protein: sum.protein + meal.protein,
      carbs: sum.carbs + meal.carbs,
      fat: sum.fat + meal.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
  const waterGlassCount = Math.round(water / 0.25);
  const waterGlasses = waterGlassCount;
  const weekDays = useMemo(() => {
    const monday = new Date(calendarCursor);
    monday.setDate(calendarCursor.getDate() - ((calendarCursor.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      const key = localDayKey(date);
      return { date, key, label: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'][index], hasFood: Boolean(mealHistory[key]?.length) };
    });
  }, [calendarCursor, mealHistory]);
  useEffect(() => {
    weekDayScales.forEach((scale, index) => {
      Animated.spring(scale, {
        toValue: weekDays[index]?.key === selectedDate ? 1.1 : 0.92,
        friction: 6,
        tension: 130,
        useNativeDriver: true,
      }).start();
    });
  }, [selectedDate, weekDays, weekDayScales]);
  useEffect(() => {
    mealTabScales.forEach((scale, index) => {
      Animated.spring(scale, {
        toValue: mealCategories[index]?.name === selectedCategory ? 1.06 : 0.94,
        friction: 6,
        tension: 130,
        useNativeDriver: true,
      }).start();
    });
  }, [mealTabScales, selectedCategory]);
  const selectedMeals = meals.filter((meal) => meal.category === selectedCategory);
  const selectedMealTotals = selectedMeals.reduce(
    (sum, meal) => ({ calories: sum.calories + meal.calories, protein: sum.protein + meal.protein, fat: sum.fat + meal.fat, carbs: sum.carbs + meal.carbs }),
    { calories: 0, protein: 0, fat: 0, carbs: 0 }
  );
  const caloriesOver = excessTone(totals.calories / macroGoals.calories);
  const proteinOver = excessTone(totals.protein / macroGoals.protein);
  const fatOver = excessTone(totals.fat / macroGoals.fat);
  const carbsOver = excessTone(totals.carbs / macroGoals.carbs);
  useEffect(() => {
    const animations = waterAnimations.map((level, index) => {
      level.stopAnimation();
      return Animated.timing(level, {
        toValue: index < waterGlasses ? 26 : 2,
        duration: index < waterGlasses ? (waterSoundEnabled ? 2000 : 480) : 280,
        delay: index < waterGlasses ? index * 24 : 0,
        useNativeDriver: false,
      });
    });
    Animated.parallel(animations).start();
  }, [waterAnimations, waterGlasses, waterSoundEnabled]);
  const localResults = useMemo(() => {
    const query = normalizeFoodName(foodQuery);
    if (!query || selectedFood) return [];
    const matchesFood = (name: string) => {
      const foodName = normalizeFoodName(name);
      const wantsFried = /\b(frit[oa]s?|saltead\w*)\b/.test(query);
      const wantsCooked = /\b(cocid[oa]s?|hervid[oa]s?|asad[oa]s?|horno|plancha)\b/.test(query);
      const baseQuery = query.replace(/\b(frit[oa]s?|saltead\w*)\b|\b(cocid[oa]s?|hervid[oa]s?|asad[oa]s?|horno|plancha)\b/g, '').trim();
      const queryTokens = baseQuery.split(/\s+/).filter((token) => token && !/^(a|al|de|del|la|el|las|los|con|en|y|para)$/.test(token));
      const meatQuery = /^(carne|carnes|vacuno|ternera|res)$/.test(baseQuery);
      const fishQuery = /^(pescado|pescados|marisco|mariscos)$/.test(baseQuery);
      const foodWords = foodName.split(/\s+/).map(singularizeFoodWord);
      const matchesText = (text: string) => {
        const normalizedText = normalizeFoodName(text);
        const candidateWords = normalizedText.split(/\s+/).map(singularizeFoodWord);
        return normalizedText.includes(baseQuery) || queryTokens.every((token) => candidateWords.some((word) => foodWordMatches(token, word)));
      };
      const matchesBase = !baseQuery || (meatQuery
        ? /carne|vacuno|ternera|res|cerdo|pollo|pavo|cordero/.test(foodName)
        : fishQuery
          ? /pescado|merluza|bacalao|salmon|atun|sardina|trucha|dorada|lubina|gamba|langostino|pulpo|calamar/.test(foodName)
          : matchesText(name) || queryTokens.every((token) => foodWords.some((word) => foodWordMatches(token, word))));
      const matchesPreparation = (!wantsFried && !wantsCooked) || (wantsFried
        ? /frit|saltead/.test(foodName)
        : /cocid|hervid|asado|horno|plancha/.test(foodName));
      return matchesBase && matchesPreparation;
    };
    const recipeResults = savedRecipeFoods.filter((food) => {
      const recipeMatchesDiet = recipeFitsDiet({ id: food.name, name: food.name, ingredients: food.searchTerms || '', instructions: '', calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat, author: 'Tú', mealSlot: food.mealSlot }, dietaryPattern);
      return recipeMatchesDiet && (matchesFood(food.name) || matchesFood(food.searchTerms || ''));
    });
    const recipeNames = new Set(recipeResults.map((food) => normalizeFoodName(food.name)));
    return [...recipeResults, ...commonFoods
      .filter((food) => matchesFood(food.name))
      .filter((food) => !recipeNames.has(normalizeFoodName(food.name)))
      .map((food) => ({ ...food, micronutrients: commonMicronutrientsForFood(food.name) }))];
  }, [dietaryPattern, foodQuery, selectedFood, savedRecipeFoods]);
  const portionFactor = Math.max(0, Number(grams) || 0) / 100;
  const recipeLogAmount = Math.max(0, Number(recipeLogGrams.trim().replace(',', '.')) || 0);
  const recipeLogFactor = recipeLogAmount / (recipeToLog?.servingGrams || 300);
  const recipeLogMicros = recipeToLog
    ? completeMicronutrients({ ...(commonMicronutrientsForFood(recipeToLog.name) || {}), ...(recipeToLog.micros || {}) })
    : completeMicronutrients();
  const portion = selectedFood
    ? {
        calories: selectedFood.calories * portionFactor,
        protein: selectedFood.protein * portionFactor,
        carbs: selectedFood.carbs * portionFactor,
        fat: selectedFood.fat * portionFactor,
      }
    : null;

  function openMealForm(category: MealCategory, meal?: Meal) {
    setEditingMealId(meal?.id ?? null);
    setSelectedCategory(category);
    setShowMealForm(true);
    setSearchMode('nombre');
    setFoodQuery('');
    setDishDescription('');
    setDishPhoto(null);
    setDishIngredients([]);
    setDishRecommendation('');
    setDishUnrecognized([]);
    setBarcode('');
    setGrams(meal ? String(meal.grams) : '100');
    setSelectedFood(meal ? { name: meal.name, calories: meal.calories * 100 / Math.max(1, meal.grams), protein: meal.protein * 100 / Math.max(1, meal.grams), carbs: meal.carbs * 100 / Math.max(1, meal.grams), fat: meal.fat * 100 / Math.max(1, meal.grams), micronutrients: scaleMicronutrients(meal.micronutrients, 100 / Math.max(1, meal.grams)), ingredients: meal.ingredients } : null);
    if (meal?.ingredients?.length) {
      setSearchMode('ia');
      setDishIngredients(meal.ingredients.map((ingredient) => {
        const food = commonFoods.find((item) => normalizeFoodName(item.name) === normalizeFoodName(ingredient.name));
        return { food: food || { name: ingredient.name, calories: meal.calories * 100 / Math.max(1, meal.grams), protein: meal.protein * 100 / Math.max(1, meal.grams), carbs: meal.carbs * 100 / Math.max(1, meal.grams), fat: meal.fat * 100 / Math.max(1, meal.grams), micronutrients: meal.micronutrients }, grams: ingredient.grams, inferred: ingredient.inferred };
      }));
    }
    setCatalogResults([]);
    setStatus('');
  }

  function closeMealForm() {
    setShowMealForm(false);
    setEditingMealId(null);
  }

  function chooseFood(food: NutritionFood) {
    setSelectedFood({ ...food, micronutrients: estimatedMicronutrientsForFood(food) });
    if (food.recipeServingGrams) setGrams(String(Math.round(food.recipeServingGrams)));
    setFoodQuery(food.name);
    setStatus('Valores nutricionales por cada 100 g.');
    Keyboard.dismiss();
  }

  function closeTodayRecipeModal() {
    setRecipeNutritionPage(0);
    setSelectedRecipeDetail(null);
    setRecipeToLog(null);
    setRecipeLogMode(false);
    setRecipeLogError('');
  }

  function openTodayRecipeLog(recipe: (typeof recipeLibrary)[number]) {
    setRecipeToLog(recipe);
    setRecipeLogGrams(String(recipe.servingGrams || 300));
    setRecipeLogError('');
    setRecipeLogSaving(false);
    setRecipeLogMode(true);
  }

  function closeRecipeLog() {
    setRecipeLogMode(false);
    setRecipeLogError('');
  }

  function addRecipeToToday() {
    if (!recipeToLog) return;
    const grams = Number(recipeLogGrams.trim().replace(',', '.'));
    if (!Number.isFinite(grams) || grams <= 0) {
      setRecipeLogError('Indica un peso en gramos mayor que cero.');
      return;
    }
    setRecipeLogSaving(true);
    try {
      const factor = grams / (recipeToLog.servingGrams || 300);
      const micros = { ...(commonMicronutrientsForFood(recipeToLog.name) || {}), ...(recipeToLog.micros || {}) };
      const meal: Meal = {
        id: `${Date.now()}-${Math.random()}`,
        name: recipeToLog.name,
        category: selectedCategory,
        grams,
        calories: recipeToLog.calories * factor,
        protein: recipeToLog.protein * factor,
        carbs: recipeToLog.carbs * factor,
        fat: recipeToLog.fat * factor,
        micronutrients: scaleMicronutrients(micros, factor),
        isDish: true,
      };
      const nextMeals = [...meals, meal];
      setMeals(nextMeals);
      setMealHistory((history) => ({ ...history, [selectedDate]: nextMeals }));
      if (meals.length === 0) setLastMealIgnitionDay(selectedDate);
      closeTodayRecipeModal();
    } catch (error) {
      setRecipeLogError(error instanceof Error ? error.message : 'No se pudo añadir la receta.');
    } finally {
      setRecipeLogSaving(false);
    }
  }

  function applyDishIngredients(ingredients: DishIngredient[], recommendation: string, unrecognized: string[], source: 'local' | 'ia', dishName?: string) {
    if (!ingredients.length) {
      setSelectedFood(null);
      setDishIngredients([]);
      setDishUnrecognized(unrecognized);
      setStatus(unrecognized.length ? `No reconocí estos ingredientes: ${unrecognized.join(', ')}.` : 'No he reconocido ingredientes; prueba a escribirlos con otro nombre.');
      setLoading(false);
      return;
    }
    const totalGrams = ingredients.reduce((sum, item) => sum + item.grams, 0);
    const totals = ingredients.reduce((sum, item) => {
      const factor = item.grams / 100;
      return {
        calories: sum.calories + item.food.calories * factor,
        protein: sum.protein + item.food.protein * factor,
        carbs: sum.carbs + item.food.carbs * factor,
        fat: sum.fat + item.food.fat * factor,
      };
    }, { calories: 0, protein: 0, carbs: 0, fat: 0 });
    const keys: MicronutrientKey[] = ['vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminB12', 'calcium', 'iron', 'potassium', 'magnesium', 'zinc'];
    const micros = Object.fromEntries(keys.map((key) => {
      const amount = ingredients.reduce((sum, item) => {
        const value = item.food.micronutrients?.[key];
        return sum + (typeof value === 'number' ? value * item.grams / 100 : 0);
      }, 0) / (totalGrams / 100);
      return [key, amount];
    })) as Micronutrients;
    const name = dishDescription.trim().slice(0, 80) || dishName?.trim().slice(0, 80) || 'Plato descrito';
    setDishIngredients(ingredients);
    setDishRecommendation(recommendation);
    setDishUnrecognized(unrecognized);
    setGrams(String(Math.round(totalGrams)));
    setSelectedFood({ name, calories: totals.calories / (totalGrams / 100), protein: totals.protein / (totalGrams / 100), carbs: totals.carbs / (totalGrams / 100), fat: totals.fat / (totalGrams / 100), micronutrients: micros, ingredients: ingredients.map(({ food, grams: ingredientGrams, inferred }) => ({ name: food.name, grams: ingredientGrams, inferred })) });
    setStatus(source === 'ia'
      ? `Análisis de IA con ${ingredients.length} ingredientes. Revisa las cantidades antes de guardar.`
      : `Análisis local con ${ingredients.length} ingredientes reconocidos; no se ha usado IA.`);
    setLoading(false);
  }

  function dismissDishKeyboard() {
    Keyboard.dismiss();
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }

  function analyzeDishLocally() {
    if (dishDescription.trim().length < 3) {
      setStatus('Escribe los ingredientes y sus cantidades para analizar el plato.');
      return;
    }
    dismissDishKeyboard();
    setLoading(true);
    setStatus('Calculando con la base local de alimentos…');
    setDishRecommendation('');
    const result = parseDishDescription(dishDescription);
    applyDishIngredients(result.ingredients, '', result.unrecognized, 'local');
  }

  async function captureDishPhoto() {
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setStatus('Permite el acceso a la cámara para fotografiar el plato.');
          return;
        }
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.55,
        base64: true,
        cameraType: 'back',
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.base64) {
        setStatus('No se pudo leer la foto. Inténtalo otra vez.');
        return;
      }
      if (asset.base64.length > 9_000_000) {
        setStatus('La foto pesa demasiado. Toma otra con menor resolución.');
        return;
      }
      const mimeType = asset.mimeType || 'image/jpeg';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        setStatus('Usa una foto JPG, PNG o WebP.');
        return;
      }
      setDishPhoto({ uri: asset.uri, base64: asset.base64, mimeType });
      setSelectedFood(null);
      setDishIngredients([]);
      setDishRecommendation('');
      setDishUnrecognized([]);
      setStatus('Foto lista. Pulsa «Analizar con IA».');
    } catch (error) {
      setStatus(error instanceof Error ? `No se pudo abrir la cámara: ${error.message}` : 'No se pudo abrir la cámara.');
    }
  }

  async function analyzeDishWithAI() {
    const description = dishDescription.trim();
    const photo = dishPhoto;
    if (description.length < 3 && !photo) {
      setStatus('Describe el plato o haz una foto para poder analizarlo.');
      return;
    }
    dismissDishKeyboard();
    setLoading(true);
    setStatus(photo ? 'La IA está analizando la foto y estimando sus nutrientes…' : 'La IA está separando los ingredientes y estimando sus nutrientes…');
    setDishRecommendation('');

    const useLocalEstimate = (reason: string) => {
      if (!description) {
        setLoading(false);
        setDishRecommendation('');
        setStatus(`${reason} No se pudo analizar la foto; vuelve a intentarlo o añade una descripción.`);
        return;
      }
      const result = parseDishDescription(description);
      applyDishIngredients(result.ingredients, '', result.unrecognized, 'local');
      setDishRecommendation('Estimación local de Nutra. El análisis avanzado requiere conexión con el servidor de IA.');
      setStatus(`${reason} He preparado una estimación local; revisa los ingredientes antes de guardar.`);
    };

    try {
      const { data, error } = await supabase.functions.invoke('analyze-dish', {
        body: {
          description: description || 'Analiza los alimentos y las cantidades visibles en esta foto.',
          ...(photo ? { imageBase64: photo.base64, mimeType: photo.mimeType } : {}),
        },
      });
      if (error) throw new Error(data?.error || error.message || 'No se pudo analizar con IA.');
      if (!data) throw new Error('Supabase no devolvió el análisis.');
      if (!Array.isArray(data.ingredients) || !data.ingredients.length) throw new Error('La IA no detectó ingredientes.');
      const ingredients = (data.ingredients as AiDishIngredient[]).slice(0, 20).map((item) => {
        const grams = Math.max(1, Number(item.grams) || 100);
        const per100 = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? value * 100 / grams : 0;
        const per100Micro = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? value * 100 / grams : null;
        const food: NutritionFood = {
          name: String(item.name || 'Ingrediente'),
          calories: per100(item.calories),
          protein: per100(item.protein),
          carbs: per100(item.carbs),
          fat: per100(item.fat),
          micronutrients: {
            vitaminA: per100Micro(item.micronutrients?.vitaminA), vitaminC: per100Micro(item.micronutrients?.vitaminC),
            vitaminD: per100Micro(item.micronutrients?.vitaminD), vitaminE: per100Micro(item.micronutrients?.vitaminE),
            vitaminB12: per100Micro(item.micronutrients?.vitaminB12), calcium: per100Micro(item.micronutrients?.calcium),
            iron: per100Micro(item.micronutrients?.iron), potassium: per100Micro(item.micronutrients?.potassium),
            magnesium: per100Micro(item.micronutrients?.magnesium), zinc: per100Micro(item.micronutrients?.zinc),
            phosphorus: per100Micro(item.micronutrients?.phosphorus), sugar: per100Micro(item.micronutrients?.sugar),
            fiber: per100Micro(item.micronutrients?.fiber), salt: per100Micro(item.micronutrients?.salt),
            saturatedFat: per100Micro(item.micronutrients?.saturatedFat),
          },
        };
        return {
          grams,
          inferred: Boolean(item.inferred),
          food: { ...food, micronutrients: estimatedMicronutrientsForFood(food) },
        };
      });
      const dishName = typeof data.dishName === 'string' ? data.dishName : '';
      if (!description && dishName) setDishDescription(dishName);
      applyDishIngredients(
        ingredients,
        typeof data.recommendation === 'string' ? data.recommendation : '',
        Array.isArray(data.unrecognized) ? data.unrecognized.map(String) : [],
        'ia',
        dishName,
      );
    } catch (error) {
      const reason = error instanceof Error ? `Falló el servidor de IA: ${error.message}.` : 'No se pudo conectar con el servidor de IA.';
      useLocalEstimate(reason);
    }
  }
  async function searchFoodCatalog() {
    const query = foodQuery.trim();
    if (query.length < 2) {
      setStatus('Escribe al menos dos letras para buscar.');
      return;
    }

    Keyboard.dismiss();
    setLoading(true);
    setCatalogResults([]);
    setStatus('Buscando en la base de alimentos…');

    try {
      const searchTerm = englishSearchTerms[normalizeFoodName(query)] || query;
      const results: NutritionFood[] = [];

      // Open Food Facts permite buscar productos por nombre y marca.
      try {
        const offUrl = new URL('https://world.openfoodfacts.org/cgi/search.pl');
        offUrl.searchParams.set('search_terms', normalizeFoodName(query));
        offUrl.searchParams.set('search_simple', '1');
        offUrl.searchParams.set('action', 'process');
        offUrl.searchParams.set('json', '1');
        offUrl.searchParams.set('page_size', '15');
        offUrl.searchParams.set('fields', 'product_name,product_name_es,brands,nutriments');
        const offResponse = await fetch(offUrl.toString());
        if (offResponse.ok) {
          const offData = await offResponse.json();
          (offData.products || []).forEach((product: any) => {
            const nutrients = product.nutriments || {};
            const value = (key: string) => {
              const raw = nutrients[key];
              return raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
            };
            const productName = product.product_name_es || product.product_name;
            const food = {
              name: productName ? `${productName}${product.brands ? ` · ${product.brands}` : ''}` : '',
              calories: value('energy-kcal_100g'),
              protein: value('proteins_100g'),
              carbs: value('carbohydrates_100g'),
              fat: value('fat_100g'),
              micronutrients: {
                vitaminA: Number.isFinite(value('vitamin-a_100g')) ? value('vitamin-a_100g') : 0,
                vitaminC: Number.isFinite(value('vitamin-c_100g')) ? value('vitamin-c_100g') : 0,
                vitaminD: Number.isFinite(value('vitamin-d_100g')) ? value('vitamin-d_100g') : 0,
                calcium: Number.isFinite(value('calcium_100g')) ? value('calcium_100g') : 0,
                iron: Number.isFinite(value('iron_100g')) ? value('iron_100g') : 0,
                potassium: Number.isFinite(value('potassium_100g')) ? value('potassium_100g') : 0,
                vitaminE: Number.isFinite(value('vitamin-e_100g')) ? value('vitamin-e_100g') : 0,
                vitaminB12: Number.isFinite(value('vitamin-b12_100g')) ? value('vitamin-b12_100g') : 0,
                magnesium: Number.isFinite(value('magnesium_100g')) ? value('magnesium_100g') : 0,
                zinc: Number.isFinite(value('zinc_100g')) ? value('zinc_100g') : 0,
                phosphorus: Number.isFinite(value('phosphorus_100g')) ? value('phosphorus_100g') : null,
                sugar: Number.isFinite(value('sugars_100g')) ? value('sugars_100g') : null,
                fiber: Number.isFinite(value('fiber_100g')) ? value('fiber_100g') : null,
                salt: Number.isFinite(value('salt_100g')) ? value('salt_100g') : null,
                saturatedFat: Number.isFinite(value('saturated-fat_100g')) ? value('saturated-fat_100g') : null,
              } as Micronutrients,
            };
            if (food.name && [food.calories, food.protein, food.carbs, food.fat].every(Number.isFinite)) {
              results.push(food);
            }
          });
        }
      } catch {
        // Si este catálogo no responde, se intenta FoodData Central.
      }

      // FoodData Central cubre alimentos genéricos y productos de marca.
      let usdaData: any = null;
      try {
        const response = await fetch(
          'https://api.nal.usda.gov/fdc/v1/foods/search?api_key=DEMO_KEY',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: searchTerm,
              pageSize: 15,
              dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)', 'Branded'],
            }),
          }
        );
        if (response.ok) usdaData = await response.json();
      } catch {
        if (results.length === 0) throw new Error('No se pudo consultar el catálogo.');
      }
      if (usdaData) {
        const data = usdaData;
        (data.foods || []).forEach((item: any) => {
          const nutrients = item.foodNutrients || [];
          const findNutrient = (ids: string[], names: string[]) => {
            const match = nutrients.find(
              (nutrient: any) =>
                ids.includes(String(nutrient.nutrientNumber)) ||
                ids.includes(String(nutrient.nutrientId)) ||
                names.some((name) => (nutrient.nutrientName || '').toLowerCase().includes(name))
            );
            return match ? Number(match.value) : NaN;
          };
          const findOptionalNutrient = (ids: string[], names: string[]) => {
            const value = findNutrient(ids, names);
            return Number.isFinite(value) ? value : null;
          };
          const food = {
            name: item.description || query,
            calories: findNutrient(['208', '1008'], ['energy']),
            protein: findNutrient(['203', '1003'], ['protein']),
            carbs: findNutrient(['205', '1005'], ['carbohydrate']),
            fat: findNutrient(['204', '1004'], ['total lipid', 'total fat']),
            micronutrients: {
              vitaminA: findOptionalNutrient(['320'], ['vitamin a, rae']),
              vitaminC: findOptionalNutrient(['401'], ['vitamin c']),
              vitaminD: findOptionalNutrient(['328'], ['vitamin d']),
              calcium: findOptionalNutrient(['301'], ['calcium']),
              iron: findOptionalNutrient(['303'], ['iron']),
              potassium: findOptionalNutrient(['306'], ['potassium']),
              vitaminE: findOptionalNutrient(['323'], ['vitamin e']),
              vitaminB12: findOptionalNutrient(['418'], ['vitamin b-12', 'vitamin b12', 'cobalamin']),
              magnesium: findOptionalNutrient(['304'], ['magnesium']),
              zinc: findOptionalNutrient(['309'], ['zinc']),
phosphorus: Number.isFinite(findNutrient(['305', '1009'], ['phosphorus'])) ? findNutrient(['305', '1009'], ['phosphorus']) : null,
              sugar: Number.isFinite(findNutrient(['269', '2000', '1063'], ['sugars, total', 'total sugars'])) ? findNutrient(['269', '2000', '1063'], ['sugars, total', 'total sugars']) : null,
              fiber: Number.isFinite(findNutrient(['291', '1079'], ['fiber, total dietary', 'dietary fiber'])) ? findNutrient(['291', '1079'], ['fiber, total dietary', 'dietary fiber']) : null,
              salt: Number.isFinite(findNutrient(['307', '1093'], ['sodium, na', 'sodium'])) ? findNutrient(['307', '1093'], ['sodium, na', 'sodium']) * 2.5 / 1000 : null,
              saturatedFat: Number.isFinite(findNutrient(['606', '1258'], ['fatty acids, total saturated', 'total saturated fat'])) ? findNutrient(['606', '1258'], ['fatty acids, total saturated', 'total saturated fat']) : null,
            } as Micronutrients,
          };
          if ([food.calories, food.protein, food.carbs, food.fat].every(Number.isFinite)) results.push(food);
        });
      }

      const uniqueResults = results.filter((food, index, all) =>
        all.findIndex((candidate) => normalizeFoodName(candidate.name) === normalizeFoodName(food.name)) === index
      ).slice(0, 25);
      setCatalogResults(uniqueResults);
      setStatus(
        uniqueResults.length
          ? `Resultados para “${query}” · valores por 100 g. Comprueba la etiqueta del producto.`
          : 'No encontramos resultados completos. Prueba otra palabra.'
      );
    } catch {
      setStatus('No se pudo consultar el catálogo. Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  }

  async function searchBarcode(value = barcode) {
    const code = value.trim();
    if (!/^\d{8,14}$/.test(code)) {
      setStatus('El código debe tener entre 8 y 14 dígitos.');
      return;
    }

    setLoading(true);
    setStatus('Buscando producto…');
    try {
      const response = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`
      );
      const data = await response.json();
      if (!response.ok || data.status !== 1 || !data.product) throw new Error('missing');

      const product = data.product;
      const nutrients = product.nutriments || {};
      const calories = Number(
        nutrients['energy-kcal_100g'] ??
          (nutrients['energy-kj_100g'] ? nutrients['energy-kj_100g'] / 4.184 : NaN)
      );
      const optionalNutrient = (key: string) => {
        const raw = nutrients[key];
        const value = raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
        return Number.isFinite(value) ? value : null;
      };
      const food: NutritionFood = {
        name: product.product_name || product.product_name_es || `Producto ${code}`,
        calories,
        protein: Number(nutrients.proteins_100g),
        carbs: Number(nutrients.carbohydrates_100g),
        fat: Number(nutrients.fat_100g),
        micronutrients: {
          vitaminA: optionalNutrient('vitamin-a_100g'),
          vitaminC: optionalNutrient('vitamin-c_100g'),
          vitaminD: optionalNutrient('vitamin-d_100g'),
          calcium: optionalNutrient('calcium_100g'),
          iron: optionalNutrient('iron_100g'),
          potassium: optionalNutrient('potassium_100g'),
          vitaminE: optionalNutrient('vitamin-e_100g'),
          vitaminB12: optionalNutrient('vitamin-b12_100g'),
          magnesium: optionalNutrient('magnesium_100g'),
          zinc: optionalNutrient('zinc_100g'),
          phosphorus: optionalNutrient('phosphorus_100g'),
          sugar: optionalNutrient('sugars_100g'),
          fiber: optionalNutrient('fiber_100g'),
          salt: optionalNutrient('salt_100g'),
          saturatedFat: optionalNutrient('saturated-fat_100g'),
        },
      };
      if (![food.calories, food.protein, food.carbs, food.fat].every(Number.isFinite)) {
        throw new Error('incomplete');
      }

      setSelectedFood({ ...food, micronutrients: estimatedMicronutrientsForFood(food) });
      setFoodQuery(food.name);
      setStatus('Producto encontrado. Ajusta los gramos consumidos.');
    } catch (error: any) {
      setStatus(
        error.message === 'missing'
          ? 'No encontramos ese producto. Revisa el código.'
          : 'No encontramos datos nutricionales completos para ese producto.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function openScanner() {
    setCameraError('');
    setTorchOn(false);
    if (!cameraPermission?.granted) {
      const permission = await requestCameraPermission();
      if (!permission.granted) {
        setStatus('Permite el acceso a la cámara para escanear el código.');
        return;
      }
    }
    scanHandled.current = false;
    setShowMealForm(false);
    setScannerOpen(true);
  }

  function closeScanner() {
    Keyboard.dismiss();
    setScannerOpen(false);
    setShowMealForm(true);
  }

  function onBarcodeScanned(result: BarcodeScanningResult) {
    if (scanHandled.current) return;
    scanHandled.current = true;
    setScannerOpen(false);
    setShowMealForm(true);
    Keyboard.dismiss();
    setBarcode(result.data);
    searchBarcode(result.data);
  }

  function saveMeal() {
    const amount = Number(grams.replace(',', '.'));
    if (!selectedFood) {
      setStatus('Busca y selecciona un alimento o producto primero.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setStatus('Escribe una cantidad en gramos mayor que cero.');
      return;
    }

    const factor = amount / 100;
    const newMeal: Meal = {
      id: editingMealId || `${Date.now()}-${Math.random()}`,
      name: selectedFood.name,
      category: selectedCategory,
      grams: amount,
      calories: selectedFood.calories * factor,
      protein: selectedFood.protein * factor,
      carbs: selectedFood.carbs * factor,
      fat: selectedFood.fat * factor,
      micronutrients: scaleMicronutrients(selectedFood.micronutrients, factor),
      ...((selectedFood.ingredients?.length || ((searchMode === 'plato' || searchMode === 'ia') && dishIngredients.length)) ? { ingredients: selectedFood.ingredients?.length ? selectedFood.ingredients.map((ingredient) => ({ ...ingredient, grams: selectedFood.recipeServingGrams ? ingredient.grams * (amount / selectedFood.recipeServingGrams) : ingredient.grams })) : dishIngredients.map(({ food, grams: ingredientGrams, inferred }) => ({ name: food.name, grams: ingredientGrams, inferred })) } : {}),
      ...((searchMode === 'plato' || searchMode === 'ia' || selectedFood.recipeServingGrams) ? { isDish: true } : {}),
    };

    const nextMeals = editingMealId ? meals.map((meal) => meal.id === editingMealId ? newMeal : meal) : [...meals, newMeal];
    setMeals(nextMeals);
    setMealHistory((history) => ({ ...history, [selectedDate]: nextMeals }));
    if (!editingMealId && meals.length === 0) setLastMealIgnitionDay(selectedDate);
    closeMealForm();
  }

  if (!fontsLoaded) return <SafeAreaView style={styles.safeArea} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <NutraRefreshScrollView onRefresh={() => setPullRefreshKey((key) => key + 1)} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.weekHeader}>
          <Text style={styles.weekHeading}>{weekDays[0].date.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }).toUpperCase()}</Text>
        </View>
        <Animated.View style={[styles.weekStrip, { opacity: weekSlide.interpolate({ inputRange: [-100, 0, 100], outputRange: [0.78, 1, 0.78], extrapolate: 'clamp' }), transform: [{ translateX: weekSlide }, { scale: weekSlide.interpolate({ inputRange: [-100, 0, 100], outputRange: [0.97, 1, 0.97], extrapolate: 'clamp' }) }] }]} {...weekSwipeResponder.panHandlers}>
          {weekDays.map((day, dayIndex) => {
            const isSelected = day.key === selectedDate;
            return (
              <View key={day.key} style={styles.weekDaySlot}>
                <Animated.View style={{ width: '100%', height: 58, transform: [{ scale: weekDayScales[dayIndex] }] }}>
                  <Pressable onPress={() => selectCalendarDate(day.key)} style={[styles.weekDay, isSelected && styles.weekDayActive]}>
                    <Text style={[styles.weekDayNumber, isSelected && styles.weekDayNumberActive]}>{day.date.getDate()}</Text>
                    <Text style={[styles.weekDayName, isSelected && styles.weekDayNameActive]}>{day.label}</Text>
                  </Pressable>
                </Animated.View>
                <View style={[styles.weekDayMark, day.hasFood && styles.weekDayMarkChecked]}>
                  {day.hasFood && <Text style={styles.weekDayMarkCheck}>✓</Text>}
                </View>
              </View>
            );
          })}
        </Animated.View>

        <View style={styles.metricsPagerFrame}>
          <Animated.View style={{ height: metricsAnimatedHeight, overflow: 'hidden' }}>
          <ScrollView
            key={metricsPagerKey}
            ref={metricsPagerRef}
            contentOffset={{ x: 0, y: 0 }}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            directionalLockEnabled
            bounces={false}
            decelerationRate="fast"
            scrollEnabled
            showsHorizontalScrollIndicator={false}
            style={styles.metricsPager}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: metricsScrollX } } }], { useNativeDriver: false })}
            scrollEventThrottle={16}
            onLayout={({ nativeEvent }) => {
              setMetricsPageWidth((width) => width === nativeEvent.layout.width ? width : nativeEvent.layout.width);
              if (metricsNeedsInitialReset.current) {
                metricsNeedsInitialReset.current = false;
                metricsPageIndexRef.current = 0;
                setMetricsPageIndex(0);
                metricsScrollX.setValue(0);
                metricsPagerRef.current?.scrollTo({ x: 0, animated: false });
              }
            }}
            onTouchStart={({ nativeEvent }) => { metricsTouchStart.current = { x: nativeEvent.pageX, y: nativeEvent.pageY, page: metricsPageIndexRef.current }; }}
            onTouchEnd={({ nativeEvent }) => {
              const start = metricsTouchStart.current;
              metricsTouchStart.current = null;
              if (!start || !metricsPageWidth) return;
              const dx = nativeEvent.pageX - start.x;
              const dy = nativeEvent.pageY - start.y;
              if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
              const nextPage = Math.max(0, Math.min(3, start.page + (dx < 0 ? 1 : -1)));
              if (nextPage !== metricsPageIndexRef.current) {
                metricsPageIndexRef.current = nextPage;
                setMetricsPageIndex(nextPage);
                metricsPagerRef.current?.scrollTo({ x: metricsPageWidth * nextPage, animated: true });
              }
            }}
            onMomentumScrollEnd={({ nativeEvent }) => {
              if (metricsPageWidth > 0) {
                const nextPage = Math.max(0, Math.min(3, Math.round(nativeEvent.contentOffset.x / metricsPageWidth)));
                metricsPageIndexRef.current = nextPage;
                setMetricsPageIndex(nextPage);
              }
            }}>
            <View style={{ width: metricsPageWidth, paddingHorizontal: 8 }}>
              <View onLayout={({ nativeEvent }) => setMetricsPageHeights((heights) => { if (heights[0] === nativeEvent.layout.height) return heights; const next = [...heights]; next[0] = nativeEvent.layout.height; return next; })} style={styles.metricGrid}>
                <MacroProgressCard label="Calorías" value={totals.calories} goal={macroGoals.calories} unit="kcal" featured overColor={caloriesOver} />
                <MacroProgressCard label="Proteína" value={totals.protein} goal={macroGoals.protein} unit="g" overColor={proteinOver} />
                <MacroProgressCard label="Grasas" value={totals.fat} goal={macroGoals.fat} unit="g" overColor={fatOver} />
                <MacroProgressCard label="Carbohidratos" value={totals.carbs} goal={macroGoals.carbs} unit="g" overColor={carbsOver} />
              </View>
            </View>
            {swipeMicroPages.map((page, index) => <View key={page.title} style={{ width: metricsPageWidth }}><NutrientSwipePage page={{ ...page, items: page.items.map((item) => ({ ...item, reference: microTargets[item.key as MicronutrientKey] ?? item.reference })) }} meals={meals} width={metricsPageWidth} onContentHeight={(height) => setMetricsPageHeights((heights) => { if (heights[index + 1] === height) return heights; const next = [...heights]; next[index + 1] = height; return next; })} /></View>)}
          </ScrollView>
          </Animated.View>
          <View style={styles.metricPagerFooter}>
            <Text style={styles.metricPagerHint}>{['Desliza para ver vitaminas  →', 'Desliza para ver minerales  →', 'Desliza para ver otros nutrientes  →', 'Desliza para volver a macros  →'][metricsPageIndex] || 'Desliza para explorar  →'}</Text>
            <View style={styles.metricPagerDots}>{[0, 1, 2, 3].map((index) => <View key={index} style={[styles.metricPagerDot, index === metricsPageIndex && styles.metricPagerDotActive]} />)}</View>
          </View>
        </View>
        {insulinProfile?.focus === 'Salud' && <View style={styles.insulinSummary}>
          <View style={styles.insulinSummaryHeading}><Text style={styles.insulinSummaryTitle}>Seguimiento de carbohidratos · {selectedCategory}</Text><Text style={styles.insulinSummaryUnit}>SOLO REGISTRO</Text></View>
          <Text style={styles.insulinSummaryValue}>{format(selectedMealTotals.carbs)} g</Text>
          <Text style={styles.insulinSummaryNote}>{selectedMeals.length ? `Carbohidratos registrados en ${selectedCategory.toLowerCase()}.` : `Añade alimentos a ${selectedCategory.toLowerCase()} para ver los carbohidratos.`}</Text>
          {!!insulinProfile.clinicianInsulinPlan?.trim() && <View style={styles.clinicianPlanSummary}><Text style={styles.clinicianPlanSummaryTitle}>Referencia de tu profesional</Text><Text style={styles.clinicianPlanSummaryText}>{insulinProfile.clinicianInsulinPlan}</Text></View>}
          <Text style={styles.insulinSummaryCaution}>Nutra solo muestra el texto que guardaste; no lo interpreta ni calcula dosis. Sigue exactamente la pauta de tu profesional y confirma carbohidratos y raciones.</Text>
        </View>}
        <View style={styles.mealTabsScroll}>
          <View style={styles.mealTabs}>
            {mealCategories.map((category, index) => (
              <Pressable key={category.name} onPress={() => setSelectedCategory(category.name)} style={styles.mealTabSlot}>
                <View style={[
                  styles.mealTabMark,
                  meals.some((meal) => meal.category === category.name) && styles.mealTabMarkChecked,
                  selectedCategory === category.name && styles.mealTabMarkActive,
                ]} />
                <Animated.View style={[styles.mealTab, selectedCategory === category.name && styles.mealTabActive, { transform: [{ scale: mealTabScales[index] }] }]}>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.mealTabText, selectedCategory === category.name && styles.mealTabTextActive]}>{category.name}</Text>
                </Animated.View>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.mealCard}>
          <View style={styles.mealSummaryHeader}>
            <View>
              <Text style={styles.mealTitle}>{selectedCategory}</Text>
              <Text style={styles.mealSummaryRdi}>OBJETIVO {Math.round((selectedMealTotals.calories / macroGoals.calories) * 100)}% · {format(selectedMealTotals.calories)} kcal</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 6 }}>
              <Text style={styles.mealSummaryMacros}>p {format(selectedMealTotals.protein)}  /  g {format(selectedMealTotals.fat)}  /  c {format(selectedMealTotals.carbs)}</Text>
              <Pressable onPress={() => { setCopySourceDay(''); setCopyMealError(''); setShowCopyMealPrompt(true); }}><Text style={styles.addMealInlineText}>Copiar de otro día ↗</Text></Pressable>
            </View>
          </View>
          {selectedMeals.length === 0 ? (
            <View style={styles.emptyMealPanel}>
              <Text style={styles.emptyMeal}>Aún no has añadido alimentos</Text>
              <Pressable style={styles.addFirstMeal} onPress={() => openMealForm(selectedCategory)}><Text style={styles.addFirstMealText}>＋  Añadir alimento</Text></Pressable>
            </View>
          ) : (
            <View style={styles.foodList}>
              {selectedMeals.map((meal) => (
                <View key={meal.id} style={styles.loggedMealEntry}>
                  <View style={styles.foodRow}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Ver información nutricional de ${meal.name}`} accessibilityHint="Mantén pulsado para abrir la lista de ingredientes y sus cantidades" onPress={() => { setSelectedMealDetail(meal); setDetailGrams(String(meal.grams)); setDetailWeightError(''); }} onLongPress={() => { void showMealIngredients(meal); }} delayLongPress={350} style={styles.foodDetailPressable}>
                      <View style={styles.foodIconBadge}><Text style={styles.foodIcon}>{foodIconFor(meal.name)}</Text></View>
                      <View style={styles.foodCopy}>
                        <Text style={styles.foodName}>{meal.name}</Text>
                        <Text style={styles.foodDetail}>{format(meal.calories)} kcal  ·  p {format(meal.protein)}  /  g {format(meal.fat)}  /  c {format(meal.carbs)}</Text>
                        {(meal.ingredients?.length || meal.isDish || /paella/i.test(meal.name)) ? <Text style={styles.mealIngredientHint}>Mantén pulsado para ver los ingredientes</Text> : null}
                      </View>
                      <Text style={styles.foodGrams}>{format(meal.grams)} g</Text>
                    </Pressable>
                    <Pressable onPress={() => removeMeal(meal.id)} hitSlop={8}><Text style={styles.removeFood}>×</Text></Pressable>
                  </View>
                </View>
              ))}

            </View>
          )}
          {selectedMeals.length > 0 && <Pressable style={styles.addMealInline} onPress={() => openMealForm(selectedCategory)}><Text style={styles.addMealInlineText}>＋  Añadir a {selectedCategory.toLowerCase()}</Text></Pressable>}
          {selectedPlanRecipe && <View style={styles.todayRecipesSection}>
            <View style={styles.todayRecipeSuggestionHeading}><Text style={styles.todayRecipesTitle}>Sugerencia para {selectedCategory.toLowerCase()}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ficha de ${selectedPlanRecipe.name}`} onPress={() => setSelectedRecipeDetail(selectedPlanRecipe)} style={styles.todayRecipeNutritionToggle}>
              {selectedPlanRecipe.image ? <Image source={{ uri: selectedPlanRecipe.image }} style={styles.todayRecipeThumbnail} resizeMode="cover" /> : <View style={styles.todayRecipeThumbnailFallback}><Text style={styles.todayRecipeExpandedImageFallbackText}>✦</Text></View>}
              <View style={styles.todayRecipeCompactCopy}><Text style={styles.todayRecipeName}>{selectedPlanRecipe.name}</Text><Text style={styles.todayRecipeMiniMacros}>{selectedPlanRecipe.calories} kcal  ·  P {selectedPlanRecipe.protein} g  ·  G {selectedPlanRecipe.fat} g  ·  C {selectedPlanRecipe.carbs} g</Text><Text style={styles.todayRecipeViewLink}>Toca para ver la receta  →</Text></View>
            </Pressable>
            <Text style={styles.todayPlanFitText}>El resto de comidas pendientes también se ajusta: {Math.round(dailyPlanTotals.calories)}/{Math.round(macroGoals.calories)} kcal · P {Math.round(dailyPlanTotals.protein)}/{Math.round(macroGoals.protein)} g · C {Math.round(dailyPlanTotals.carbs)}/{Math.round(macroGoals.carbs)} g · G {Math.round(dailyPlanTotals.fat)}/{Math.round(macroGoals.fat)} g. Micros cercanos: {dailyPlanMicroCoverage}/{Object.keys(microTargets).length}.</Text>
          </View>}
        </View>

        <View style={styles.waterCard}>
          <View style={styles.waterTopRow}>
            <View><Text style={styles.waterTitle}>Hidratación</Text><Text style={styles.waterSubtitle}>Meta 2,5 L · toca el vaso + para añadirlo</Text></View>
            <View style={styles.waterAmount}><Text style={styles.waterNumber}>{water.toFixed(2).replace('.', ',')}</Text><Text style={styles.waterUnit}> L · {waterGlassCount} vasos</Text></View>
          </View>
          <View style={styles.waterGlasses}>
            {Array.from({ length: waterGlassCount + 1 }, (_, index) => {
              const filled = index < waterGlassCount;
              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`${filled ? 'Vaso registrado' : 'Añadir vaso'} ${index + 1}`}
                  style={[styles.waterGlassButton, filled && styles.waterGlassButtonFilled]}
                  onPress={() => toggleWaterGlass(index)}>
                  <View style={[styles.waterGlassCup, filled && styles.waterGlassCupFilled]}>
                    <Animated.View style={[styles.waterGlassLiquid, { height: waterAnimations[index] || (filled ? 26 : 2) }]} />
                    <View pointerEvents="none" style={styles.waterGlassShine} />
                    {index === waterGlassCount && <Text style={styles.waterGlassPlus}>＋</Text>}
                  </View>
                  <Text style={[styles.waterGlassNumber, filled && styles.waterGlassNumberFilled]}>{String(index + 1).padStart(2, '0')}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.waterTrack}><View style={[styles.waterFill, { width: `${Math.min((water / 2.5) * 100, 100)}%` }]} /></View>
          <Text style={styles.waterHint}>Puedes desactivar el sonido en Perfil.</Text>
        </View>

      </NutraRefreshScrollView>

      <Modal visible={showMealForm} transparent animationType="slide" onRequestClose={closeMealForm}>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView style={styles.modalKeyboardArea} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeMealForm} accessibilityRole="button" accessibilityLabel="Cerrar ventana" />
          <ScrollView style={[styles.modalScroll, styles.mealFormScroll]} contentContainerStyle={styles.modalCard} keyboardShouldPersistTaps="always" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets nestedScrollEnabled scrollEnabled showsVerticalScrollIndicator bounces={false}>
            <View style={styles.modalGrip} />
            <View style={styles.modalHeader}>
              <View style={styles.modalHeadingRow}>
                <View style={styles.modalMark}><Text style={styles.modalMarkText}>✳</Text></View>
                <View>
                  <Text style={styles.modalEyebrow}>NUEVO REGISTRO</Text>
                  <Text style={styles.modalTitle}>¿Qué has comido?</Text>
                  <Text style={styles.modalSubtitle}>Se añadirá a {selectedCategory}</Text>
                </View>
              </View>
              <Pressable style={styles.modalCloseButton} onPress={closeMealForm}><Text style={styles.modalClose}>✕</Text></Pressable>
            </View>

            <View style={styles.searchTabs}>
              <Pressable style={[styles.searchTab, searchMode === 'nombre' && styles.searchTabActive]} onPress={() => { setSearchMode('nombre'); setSelectedFood(null); setDishIngredients([]); setStatus(''); }}><Text style={styles.searchTabIcon}>⌕</Text><Text style={styles.searchTabText}>Nombre</Text></Pressable>
              <Pressable style={[styles.searchTab, searchMode === 'plato' && styles.searchTabActive]} onPress={() => { setSearchMode('plato'); setStatus(''); setSelectedFood(null); setDishIngredients([]); }}><Text style={[styles.searchTabIcon, styles.dishTabIcon]}>✳</Text><Text style={styles.searchTabText}>Plato</Text></Pressable>
              <Pressable style={[styles.searchTab, searchMode === 'ia' && styles.searchTabActive]} onPress={() => { setSearchMode('ia'); setStatus(''); setSelectedFood(null); setDishIngredients([]); }}><Text style={styles.searchTabIcon}>✧</Text><Text style={styles.searchTabText}>IA</Text></Pressable>
              <Pressable style={[styles.searchTab, searchMode === 'codigo' && styles.searchTabActive]} onPress={() => { setSearchMode('codigo'); setStatus(''); setSelectedFood(null); setDishIngredients([]); void openScanner(); }}><Text style={styles.searchTabIcon}>▦</Text><Text style={styles.searchTabText}>Escanear</Text></Pressable>
            </View>
            {searchMode === 'nombre' ? (
              <>
                <Text style={styles.inputLabel}>ALIMENTO O PRODUCTO</Text>
                <TextInput style={styles.input} placeholder="Ej. batata, arroz, manzana" placeholderTextColor={colors.muted} value={foodQuery} onChangeText={(value) => { setFoodQuery(value); setSelectedFood(null); setCatalogResults([]); }} />
                <Pressable style={styles.searchButton} onPress={searchFoodCatalog} disabled={loading}>
                  {loading ? <ActivityIndicator color={colors.green} /> : <Text style={styles.searchButtonText}>Buscar en la base de alimentos</Text>}
                </Pressable>
                {localResults.map((food) => (
                  <Pressable key={food.name} style={styles.resultRow} onPress={() => chooseFood(food)}>
                    <Text style={styles.resultName}>{food.name}</Text><Text style={styles.resultCalories}>{food.calories} kcal / 100 g</Text>
                  </Pressable>
                ))}
                {catalogResults.map((food, index) => (
                  <Pressable key={`${food.name}-${index}`} style={styles.resultRow} onPress={() => chooseFood(food)}>
                    <Text style={styles.resultName}>{food.name}</Text><Text style={styles.resultCalories}>{format(food.calories)} kcal / 100 g</Text>
                  </Pressable>
                ))}
              </>
            ) : searchMode === 'codigo' ? (
              <>
                <Text style={styles.inputLabel}>CÓDIGO DEL PRODUCTO</Text>
                <TextInput style={[styles.input, Platform.OS === 'web' && styles.webInput]} placeholder="Escanea o escribe el código" placeholderTextColor={colors.muted} value={barcode} onChangeText={setBarcode} keyboardType="number-pad" onSubmitEditing={() => searchBarcode()} />
                <Pressable style={styles.searchButton} onPress={openScanner}><Text style={styles.searchButtonText}>▣ Abrir cámara para escanear</Text></Pressable>
                <Pressable style={styles.searchButton} onPress={() => searchBarcode()} disabled={loading}><Text style={styles.searchButtonText}>Buscar producto</Text></Pressable>
              </>
            ) : (
              <>
                <Text style={styles.inputLabel}>{searchMode === 'ia' ? 'DESCRIBE EL PLATO O HAZ UNA FOTO' : 'AÑADE LOS INGREDIENTES Y SUS CANTIDADES'}</Text>
                <TextInput
                  style={[styles.dishDescriptionInput, Platform.OS === 'web' && styles.webInput]}
                  placeholder={searchMode === 'ia' ? 'Ej. paella con pollo, verduras y marisco' : 'Ej. 150 g de pollo, 200 g de arroz y 1 huevo'}
                  placeholderTextColor={colors.muted}
                  value={dishDescription}
                  onChangeText={(value) => { setDishDescription(value); setSelectedFood(null); setDishIngredients([]); setDishRecommendation(''); setDishUnrecognized([]); setStatus(''); }}
                  multiline
                  textAlignVertical="top"
                />
                {searchMode === 'ia' && (
                  <View style={styles.dishPhotoTools}>
                    <Pressable accessibilityRole="button" onPress={() => void captureDishPhoto()} disabled={loading} style={[styles.dishPhotoButton, loading && { opacity: 0.55 }]}>
                      <Text style={styles.dishPhotoButtonText}>{dishPhoto ? '📷 Hacer otra foto' : '📷 Hacer una foto del plato'}</Text>
                    </Pressable>
                    {dishPhoto && (
                      <View style={styles.dishPhotoPreview}>
                        <Image source={{ uri: dishPhoto.uri }} style={styles.dishPhotoThumbnail} resizeMode="cover" />
                        <Text style={styles.dishPhotoReady}>Foto lista para analizar</Text>
                        <Pressable accessibilityRole="button" accessibilityLabel="Quitar foto" onPress={() => { setDishPhoto(null); setStatus(''); }} style={styles.dishPhotoRemove}>
                          <Text style={styles.dishPhotoRemoveText}>Quitar</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                )}
                <Pressable style={styles.searchButton} onPress={searchMode === 'ia' ? analyzeDishWithAI : analyzeDishLocally} disabled={loading}>
                  {loading ? <ActivityIndicator color={colors.green} /> : <Text style={styles.searchButtonText}>{searchMode === 'ia' ? 'Analizar con IA' : 'Analizar ingredientes'}</Text>}
                </Pressable>
                {!!status && <Text style={styles.modalStatus}>{status}</Text>}
                {selectedFood && <Text style={styles.selectedFood}>✓  {selectedFood.name}<Text style={styles.selectedFoodDetail}>  ·  valores por 100 g</Text></Text>}
                {!!dishIngredients.length && (
                  <View style={styles.dishIngredientsPanel}>
                    <Text style={styles.dishIngredientsTitle}>INGREDIENTES DETECTADOS · EDITABLES</Text>
                    {dishIngredients.map((item, index) => (
                      <View key={`${item.food.name}-${index}`} style={styles.dishIngredientRow}>
                        <Text style={styles.dishIngredientName}>{item.food.name}</Text>
                        <TextInput value={String(Math.round(item.grams))} keyboardType="decimal-pad" onChangeText={(value) => { const amount = Number(value.replace(',', '.')); if (Number.isFinite(amount) && amount > 0) { const next = dishIngredients.map((entry, i) => i === index ? { ...entry, grams: amount } : entry); applyDishIngredients(next, dishRecommendation, dishUnrecognized, 'ia'); } }} style={styles.dishIngredientAmount} />
                        <Pressable onPress={() => { const next = dishIngredients.filter((_, i) => i !== index); applyDishIngredients(next, dishRecommendation, dishUnrecognized, 'ia'); }}><Text style={styles.removeFood}>×</Text></Pressable>
                      </View>
                    ))}
                    <View style={styles.dishIngredientRow}>
                      <TextInput value={newDishIngredient} onChangeText={setNewDishIngredient} placeholder="Añadir ingrediente" placeholderTextColor={colors.muted} style={[styles.dishIngredientName, { minWidth: 100 }]} />
                      <Pressable onPress={() => { const query = normalizeFoodName(newDishIngredient); const food = commonFoods.find((item) => normalizeFoodName(item.name) === query || normalizeFoodName(item.name).includes(query)); if (!food || !query) { setStatus('Busca un alimento conocido por su nombre exacto para añadirlo.'); return; } applyDishIngredients([...dishIngredients, { food, grams: 100, inferred: false }], dishRecommendation, dishUnrecognized, 'ia'); setNewDishIngredient(''); }}><Text style={styles.dishIngredientAmount}>＋ Añadir</Text></Pressable>
                    </View>
                    {!!dishUnrecognized.length && <Text style={styles.dishUnknown}>No incluidos: {dishUnrecognized.join(', ')}</Text>}
                    <Text style={styles.dishEstimateNote}>Estimación orientativa. “Estimado” indica que se asignó una cantidad orientativa al no especificarla.</Text>
                    {!!dishRecommendation && <Text style={styles.dishRecommendation}>{dishRecommendation}</Text>}
                  </View>
                )}
              </>
            )}

            {selectedFood && (searchMode === 'nombre' || searchMode === 'codigo') && <Text style={styles.selectedFood}>✓  {selectedFood.name}<Text style={styles.selectedFoodDetail}>  ·  valores por 100 g</Text></Text>}
            {searchMode !== 'plato' && searchMode !== 'ia' && (
              <View style={styles.amountHeader}>
                <View><Text style={styles.inputLabel}>CANTIDAD CONSUMIDA</Text><Text style={styles.amountHint}>Ajusta los gramos de tu porción</Text></View>
                <View style={styles.gramInputWrap}>
                  <TextInput style={styles.gramInput} placeholder="100" placeholderTextColor={colors.muted} keyboardType="decimal-pad" value={grams} onChangeText={setGrams} />
                  <Text style={styles.gramUnit}>g</Text>
                </View>
              </View>
            )}
            <View style={styles.nutritionPreview}>
              <NutritionValue label="kcal" value={portion ? format(portion.calories) : '—'} />
              <NutritionValue label="Proteína" value={portion ? `${format(portion.protein)} g` : '—'} />
              <NutritionValue label="Carbos" value={portion ? `${format(portion.carbs)} g` : '—'} />
              <NutritionValue label="Grasas" value={portion ? `${format(portion.fat)} g` : '—'} />
            </View>

            {(searchMode === 'plato' || searchMode === 'ia') && selectedFood?.micronutrients && (
              <View style={styles.dishMicrosPanel}>
                <Text style={styles.dishIngredientsTitle}>MICRONUTRIENTES ESTIMADOS · PORCIÓN</Text>
                <View style={styles.dishMicrosGrid}>
                  {([
                    ['Vit. A', 'vitaminA', 'µg'], ['Vit. C', 'vitaminC', 'mg'], ['Vit. D', 'vitaminD', 'µg'],
                    ['Vit. E', 'vitaminE', 'mg'], ['Vit. B12', 'vitaminB12', 'µg'],
                    ['Calcio', 'calcium', 'mg'], ['Hierro', 'iron', 'mg'], ['Potasio', 'potassium', 'mg'],
                    ['Magnesio', 'magnesium', 'mg'], ['Zinc', 'zinc', 'mg'],
                  ] as const).map(([label, key, unit]) => {
                    const value = selectedFood.micronutrients?.[key];
                    return <Text key={key} style={styles.dishMicroItem}>{label}  {typeof value === 'number' ? `${format(value * portionFactor)} ${unit}` : '—'}</Text>;
                  })}
                </View>
              </View>
            )}

            <Pressable style={styles.saveButton} onPress={saveMeal}>
              <Text style={styles.saveButtonText}>{editingMealId ? 'Guardar cambios' : `Añadir a ${selectedCategory}`}  →</Text>
            </Pressable>
            {!!status && (searchMode === 'nombre' || searchMode === 'codigo') && <Text style={styles.modalStatus}>{status}</Text>}
            <Text style={styles.modalHint}>{searchMode === 'plato' ? 'Análisis local con los alimentos conocidos por la app; no usa IA. Añade cantidades para mejorar la estimación.' : searchMode === 'ia' ? 'La IA interpreta el plato y estima ingredientes; revisa los alimentos y sus cantidades antes de registrar.' : 'Busca alimentos y marcas por nombre, por ejemplo: Steinburg, Mahou, vino tinto, Coca-Cola o Powerade. Los valores pueden variar por producto; revisa su etiqueta.'}</Text>
          </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal visible={showCopyMealPrompt} transparent animationType="slide" onRequestClose={() => setShowCopyMealPrompt(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowCopyMealPrompt(false)} accessibilityRole="button" accessibilityLabel="Cerrar ventana" />
          <ScrollView style={[styles.modalScroll, styles.mealFormScroll]} contentContainerStyle={styles.modalCard} keyboardShouldPersistTaps="always" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets nestedScrollEnabled scrollEnabled showsVerticalScrollIndicator bounces={false}>
            <View style={styles.modalGrip} />
            <Text style={styles.modalTitle}>Copiar {selectedCategory.toLowerCase()}</Text>
            <Text style={styles.modalSubtitle}>Elige un día reciente o busca una fecha anterior. Solo se añadirán comidas de {selectedCategory.toLowerCase()} a {selectedDate}; no se borrará lo que ya tienes.</Text>
            <Text style={styles.detailSectionTitle}>DÍAS RECIENTES</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {Array.from({ length: 14 }, (_, index) => {
                const day = new Date(`${selectedDate}T12:00:00`);
                day.setDate(day.getDate() - (index + 1));
                const dayKey = localDayKey(day);
                const count = (mealHistory[dayKey] || []).filter((meal) => meal.category === selectedCategory).length;
                return <Pressable key={dayKey} accessibilityRole="button" onPress={() => { setCopyMealError(''); setCopySourceDay(dayKey); copyMealsFromDay(dayKey); }} style={[styles.mealTab, !count && { opacity: 0.55 }]}>
                  <Text style={styles.mealTabText}>{index === 0 ? 'Ayer' : day.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} · {count}</Text>
                </Pressable>;
              })}
            </View>
            {!!copyMealError && <Text style={{ color: '#F0A18B', fontSize: 10, lineHeight: 15, marginTop: 8 }}>{copyMealError}</Text>}
            <Text style={styles.detailSectionTitle}>OTRO DÍA</Text>
            <Text style={styles.modalSubtitle}>También puedes copiar comidas de cualquier fecha anterior.</Text>
            <TextInput value={copySourceDay} onChangeText={(value) => { setCopySourceDay(value); setCopyMealError(''); }} placeholder="AAAA-MM-DD" placeholderTextColor={colors.muted} style={[styles.input, Platform.OS === 'web' && styles.webInput]} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
            <Pressable style={styles.saveButton} onPress={() => copyMealsFromDay()}><Text style={styles.saveButtonText}>Buscar y copiar comidas</Text></Pressable>
            <Pressable onPress={() => setShowCopyMealPrompt(false)}><Text style={styles.modalStatus}>Cancelar</Text></Pressable>
          </ScrollView>
        </View>
      </Modal>
      <Modal visible={ingredientDetailMeal !== null} transparent animationType="slide" onRequestClose={() => setIngredientDetailMeal(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={[StyleSheet.absoluteFill, { zIndex: 0 }]} onPress={() => setIngredientDetailMeal(null)} accessibilityRole="button" accessibilityLabel="Cerrar ventana" />
          <SwipeDismissScrollView onSwipeDismiss={() => setIngredientDetailMeal(null)} style={styles.modalScroll} contentContainerStyle={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeadingRow}>
                <View style={styles.modalMark}><Text style={styles.modalMarkText}>{ingredientDetailMeal ? foodIconFor(ingredientDetailMeal.name) : '✳'}</Text></View>
                <View style={styles.detailTitleBlock}>
                  <Text style={styles.modalEyebrow}>INGREDIENTES DEL PLATO</Text>
                  <Text style={styles.modalTitle} numberOfLines={2}>{ingredientDetailMeal?.name ?? 'Plato'}</Text>
                  <Text style={styles.modalSubtitle}>Cantidades registradas</Text>
                </View>
              </View>
              <Pressable style={styles.modalCloseButton} accessibilityRole="button" accessibilityLabel="Cerrar ingredientes" onPress={() => setIngredientDetailMeal(null)}><Text style={styles.modalClose}>✕</Text></Pressable>
            </View>
            {ingredientDetailLoading ? (
              <View style={styles.ingredientsLoading}><ActivityIndicator color={colors.green} size="large" /><Text style={styles.ingredientsLoadingText}>Analizando el plato…</Text></View>
            ) : ingredientDetailError ? (
              <Text style={styles.modalStatus}>{ingredientDetailError}</Text>
            ) : ingredientDetailItems.length ? (
              <View style={styles.dishIngredientsPanel}>
                <Text style={styles.dishIngredientsTitle}>ALIMENTOS Y PESO</Text>
                {ingredientDetailItems.map((ingredient, index) => (
                  <View key={`${ingredient.name}-${index}`} style={styles.dishIngredientRow}>
                    <Text style={styles.dishIngredientName}>{ingredient.name}</Text>
                    <Text style={styles.dishIngredientAmount}>{format(ingredient.grams)} g{ingredient.inferred ? ' · estimado' : ''}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.modalStatus}>Este alimento no tiene ingredientes guardados.</Text>
            )}
            <Text style={styles.ingredientsFootnote}>Las cantidades pueden ser aproximadas cuando se han inferido a partir del nombre del plato.</Text>
          </SwipeDismissScrollView>
        </View>
      </Modal>
      <Modal visible={selectedMealDetail !== null} transparent animationType="fade" onRequestClose={() => setSelectedMealDetail(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedMealDetail(null)} accessibilityRole="button" accessibilityLabel="Cerrar ventana" />
          <SwipeDismissScrollView onSwipeDismiss={() => setSelectedMealDetail(null)} containerStyle={styles.detailModalScroll} style={{ flex: 1, width: '100%' }} contentContainerStyle={styles.detailModalCard} nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator persistentScrollbar>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeadingRow}>
                <View style={styles.modalMark}><Text style={styles.modalMarkText}>{selectedMealDetail ? foodIconFor(selectedMealDetail.name) : '✳'}</Text></View>
                <View style={styles.detailTitleBlock}>
                  <Text style={styles.modalEyebrow}>FICHA NUTRICIONAL · {selectedMealDetail?.grams ? `${format(selectedMealDetail.grams)} G` : ''}</Text>
                  <Text style={styles.modalTitle} numberOfLines={2}>{selectedMealDetail?.name ?? 'Alimento'}</Text>
                  <Text style={styles.modalSubtitle}>{selectedMealDetail?.category}</Text>
                </View>
              </View>
              <Pressable style={styles.modalCloseButton} accessibilityRole="button" accessibilityLabel="Cerrar ficha" onPress={() => setSelectedMealDetail(null)}><Text style={styles.modalClose}>✕</Text></Pressable>
            </View>

            {selectedMealDetail && <>
              <View style={{ marginTop: 16, marginBottom: 8, padding: 14, borderRadius: 16, backgroundColor: '#22241E', borderWidth: 1, borderColor: '#41452C' }}>
                <Text style={styles.detailEyebrow}>MODIFICAR CANTIDAD</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, width: '100%' }}>
                  <TextInput value={detailGrams} onChangeText={(value) => { setDetailGrams(value); setDetailWeightError(''); }} keyboardType="decimal-pad" placeholder="Peso (g)" placeholderTextColor="#85877D" style={{ flex: 1, minWidth: 0, color: '#F3F4EE', fontSize: 15, fontWeight: '700', paddingVertical: 9, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: '#41452C', backgroundColor: '#151612' }} />
                  <Pressable accessibilityRole="button" onPress={saveDetailWeight} style={{ flexShrink: 0, backgroundColor: '#E8FF64', borderRadius: 11, paddingVertical: 11, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#202119', fontWeight: '800', fontSize: 10 }}>Guardar</Text></Pressable>
                </View>
                {!!detailWeightError && <Text style={{ color: '#FF8C82', fontSize: 10, marginTop: 7 }}>{detailWeightError}</Text>}
              </View>
            </>}
            {selectedMealDetail && (() => {
              const rating = getHealthRating(selectedMealDetail.name);
              const nutrients = selectedMealDetail.micronutrients;
              const microRows: { label: string; value: number | null | undefined; unit: string }[] = [
                { label: 'Vitamina A', value: nutrients?.vitaminA, unit: 'µg' },
                { label: 'Vitamina C', value: nutrients?.vitaminC, unit: 'mg' },
                { label: 'Vitamina D', value: nutrients?.vitaminD, unit: 'µg' },
                { label: 'Vitamina E', value: nutrients?.vitaminE, unit: 'mg' },
                { label: 'Vitamina B12', value: nutrients?.vitaminB12, unit: 'µg' },
                { label: 'Calcio', value: nutrients?.calcium, unit: 'mg' },
                { label: 'Hierro', value: nutrients?.iron, unit: 'mg' },
                { label: 'Potasio', value: nutrients?.potassium, unit: 'mg' },
                { label: 'Magnesio', value: nutrients?.magnesium, unit: 'mg' },
                { label: 'Zinc', value: nutrients?.zinc, unit: 'mg' },
                { label: 'Fósforo', value: nutrients?.phosphorus, unit: 'mg' },
                { label: 'Azúcar', value: nutrients?.sugar, unit: 'g' },
                { label: 'Fibra', value: nutrients?.fiber, unit: 'g' },
                { label: 'Sal', value: nutrients?.salt, unit: 'g' },
                { label: 'Grasas saturadas', value: nutrients?.saturatedFat, unit: 'g' },
              ].filter((item) => item.value !== null && item.value !== undefined);
              return (
                <>
                  <View style={styles.detailCaloriesCard}>
                    <View><Text style={styles.detailEyebrow}>ENERGÍA DE LA PORCIÓN</Text><Text style={styles.detailCalories}>{format(selectedMealDetail.calories)} <Text style={styles.detailCaloriesUnit}>kcal</Text></Text></View>
                    <View style={styles.detailPortion}><Text style={styles.detailPortionValue}>{format(selectedMealDetail.grams)} g</Text><Text style={styles.detailEyebrow}>CANTIDAD</Text></View>
                  </View>
                  <Text style={styles.detailSectionTitle}>Macronutrientes</Text>
                  <View style={styles.detailMacroGrid}>
                    <DetailNutrient label="Proteína" value={`${format(selectedMealDetail.protein)} g`} color="#E8FF64" />
                    <DetailNutrient label="Carbohidratos" value={`${format(selectedMealDetail.carbs)} g`} color="#9BC8FF" />
                    <DetailNutrient label="Grasas" value={`${format(selectedMealDetail.fat)} g`} color="#FFB86B" />
                  </View>
                  <Text style={styles.detailSectionTitle}>Vitaminas y minerales</Text>
                  {microRows.length ? (
                    <View style={styles.detailMicroList}>{microRows.map((item) => <View key={item.label} style={styles.detailMicroRow}><Text style={styles.detailMicroLabel}>{item.label}</Text><Text style={styles.detailMicroValue}>{format(item.value ?? 0)} {item.unit}</Text></View>)}</View>
                  ) : <Text style={styles.detailEmpty}>No hay datos de micronutrientes disponibles para este alimento.</Text>}
                  <View style={styles.healthCard}>
                    <View style={styles.healthScore}><Text style={styles.healthScoreNumber}>{rating.score}</Text><Text style={styles.healthScoreOutOf}>/10</Text></View>
                    <View style={styles.healthCopy}><Text style={styles.detailEyebrow}>VALORACIÓN ORIENTATIVA</Text><Text style={styles.healthReason}>{rating.reason}</Text></View>
                  </View>
                  <Text style={styles.detailDisclaimer}>Valores de referencia por 100 g y estimaciones específicas por alimento. Pueden variar por variedad, marca, cocción y escurrido; los valores estimados no sustituyen un análisis o una etiqueta del producto.</Text>
                </>
              );
            })()}
          </SwipeDismissScrollView>
        </View>
      </Modal>

      <Modal visible={selectedRecipeDetail !== null} transparent animationType="fade" onRequestClose={closeTodayRecipeModal}>
        <View style={styles.modalBackdrop}><SwipeDismissScrollView onSwipeDismiss={closeTodayRecipeModal} style={styles.detailModalScroll} contentContainerStyle={styles.detailModalCard}>

          {selectedRecipeDetail && <>
            <View style={styles.todayRecipeDetailHero}>{selectedRecipeDetail.image ? <Image source={{ uri: selectedRecipeDetail.image }} style={styles.todayRecipeDetailImage} /> : <View style={styles.todayRecipeDetailImageFallback}><Text style={styles.todayRecipeExpandedImageFallbackText}>NUTRA · RECETA</Text></View>}<View style={styles.todayRecipeDetailShade} /><Pressable accessibilityRole="button" accessibilityLabel="Cerrar receta" onPress={closeTodayRecipeModal} style={styles.todayRecipeDetailClose}><Text style={styles.modalClose}>✕</Text></Pressable><View style={styles.todayRecipeDetailTitle}><Text style={styles.modalEyebrow}>{selectedRecipeDetail.mealSlot?.toUpperCase()} · 1 PORCIÓN</Text><Text style={styles.todayRecipeDetailName}>{selectedRecipeDetail.name}</Text></View></View>
            <ScrollView
              ref={recipeNutritionPagerRef}
              horizontal
              pagingEnabled
              nestedScrollEnabled
              directionalLockEnabled
              bounces={false}
              decelerationRate="fast"
              scrollEnabled
              showsHorizontalScrollIndicator={false}
              style={styles.recipeNutritionSwipe}
              contentContainerStyle={styles.recipeNutritionSwipeContent}
              onLayout={({ nativeEvent }) => setRecipeNutritionWidth(nativeEvent.layout.width)}
              onTouchStart={({ nativeEvent }) => { recipeNutritionTouchStart.current = { x: nativeEvent.pageX, y: nativeEvent.pageY }; }}
              onTouchEnd={({ nativeEvent }) => {
                const start = recipeNutritionTouchStart.current;
                recipeNutritionTouchStart.current = null;
                if (!start) return;
                const dx = nativeEvent.pageX - start.x;
                const dy = nativeEvent.pageY - start.y;
                if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
                const nextPage = Math.max(0, Math.min(3, recipeNutritionPage + (dx < 0 ? 1 : -1)));
                if (nextPage === recipeNutritionPage) return;
                setRecipeNutritionPage(nextPage);
                requestAnimationFrame(() => recipeNutritionPagerRef.current?.scrollTo({ x: nextPage * recipeNutritionWidth, animated: true }));
              }}
              onMomentumScrollEnd={({ nativeEvent }) => {
                if (recipeNutritionWidth > 0) setRecipeNutritionPage(Math.round(nativeEvent.contentOffset.x / recipeNutritionWidth));
              }}
            >
              <View style={[styles.recipeNutritionSwipeSlot, { width: Math.min(Dimensions.get('window').width - 84, 484) }]}><View style={styles.recipeNutritionSwipePage}>
                <Text style={styles.todayRecipeDetailSection}>MACROS</Text>
                <View style={styles.todayRecipeDetailMacros}><NutritionValue label="kcal" value={`${selectedRecipeDetail.calories}`} /><NutritionValue label="Proteína" value={`${selectedRecipeDetail.protein} g`} /><NutritionValue label="Carbos" value={`${selectedRecipeDetail.carbs} g`} /><NutritionValue label="Grasas" value={`${selectedRecipeDetail.fat} g`} /></View>
                <Text style={styles.recipeNutritionSwipeHint}>Desliza para ver las vitaminas  →</Text>
              </View></View>
              <View style={[styles.recipeNutritionSwipeSlot, { width: Math.min(Dimensions.get('window').width - 84, 484) }]}><View style={styles.recipeNutritionSwipePage}>
                <Text style={styles.todayRecipeDetailSection}>VITAMINAS</Text>
                {Object.entries(selectedRecipeDetail.micros || {}).filter(([key, amount]) => vitaminMicroKeys.includes(key) && typeof amount === 'number').length ? <View style={styles.recipeMicrosGrid}>{Object.entries(selectedRecipeDetail.micros || {}).filter(([key, amount]) => vitaminMicroKeys.includes(key) && typeof amount === 'number').map(([key, amount]) => <View key={key} style={styles.recipeMicroCard}><Text style={styles.recipeMicroName}>{microDisplayName(key)}</Text><Text style={styles.recipeMicroAmount}>{Number(amount).toFixed(1)} {microDisplayUnit(key)}</Text></View>)}</View> : <Text style={styles.recipeMicrosEmpty}>Sin datos de vitaminas para esta receta.</Text>}
                <Text style={styles.recipeNutritionSwipeHint}>Desliza para ver los minerales  →</Text>
              </View></View>
              <View style={[styles.recipeNutritionSwipeSlot, { width: Math.min(Dimensions.get('window').width - 84, 484) }]}><View style={styles.recipeNutritionSwipePage}>
                <Text style={styles.todayRecipeDetailSection}>MINERALES</Text>
                {Object.entries(selectedRecipeDetail.micros || {}).filter(([key, amount]) => mineralMicroKeys.includes(key) && typeof amount === 'number').length ? <View style={styles.recipeMicrosGrid}>{Object.entries(selectedRecipeDetail.micros || {}).filter(([key, amount]) => mineralMicroKeys.includes(key) && typeof amount === 'number').map(([key, amount]) => <View key={key} style={styles.recipeMicroCard}><Text style={styles.recipeMicroName}>{microDisplayName(key)}</Text><Text style={styles.recipeMicroAmount}>{Number(amount).toFixed(1)} {microDisplayUnit(key)}</Text></View>)}</View> : <Text style={styles.recipeMicrosEmpty}>Sin datos de minerales para esta receta.</Text>}
                <Text style={styles.recipeNutritionSwipeHint}>Desliza para ver otros nutrientes  →</Text>
              </View></View>
              <View style={[styles.recipeNutritionSwipeSlot, { width: Math.min(Dimensions.get('window').width - 84, 484) }]}><View style={styles.recipeNutritionSwipePage}>
                <Text style={styles.todayRecipeDetailSection}>OTROS</Text>
                {otherMicroKeys.some((key) => typeof selectedRecipeDetail.micros?.[key as keyof NonNullable<typeof selectedRecipeDetail.micros>] === 'number') ? <View style={styles.recipeMicrosGrid}>{otherMicroKeys.filter((key) => typeof selectedRecipeDetail.micros?.[key as keyof NonNullable<typeof selectedRecipeDetail.micros>] === 'number').map((key) => <View key={key} style={styles.recipeMicroCard}><Text style={styles.recipeMicroName}>{microDisplayName(key)}</Text><Text style={styles.recipeMicroAmount}>{Number(selectedRecipeDetail.micros?.[key as keyof NonNullable<typeof selectedRecipeDetail.micros>]).toFixed(1)} {microDisplayUnit(key)}</Text></View>)}</View> : <Text style={styles.recipeMicrosEmpty}>La ficha de esta receta todavía no contiene valores verificados de fósforo, azúcar, fibra, sal y grasas saturadas.</Text>}
                <Text style={styles.recipeNutritionSwipeHint}>← Desliza para volver a los minerales</Text>
              </View></View>
            </ScrollView>
            <View style={styles.todayRecipeDetailPanel}><Text style={styles.todayRecipeDetailSection}>INGREDIENTES</Text>{getRecipeIngredientsForDisplay(selectedRecipeDetail).length ? <View style={styles.recipeIngredientList}>{getRecipeIngredientsForDisplay(selectedRecipeDetail).map((ingredient, index) => <Text key={`${selectedRecipeDetail.id}-ingredient-${index}`} style={styles.recipeIngredientLine}>•  {ingredient}</Text>)}</View> : <Text style={styles.todayRecipeDetailBody}>No se pudieron identificar ingredientes en el nombre ni en la preparación.</Text>}</View>
            {!!selectedRecipeDetail.nutritionNote && <Text style={styles.todayRecipeDetailBody}>{selectedRecipeDetail.nutritionNote}</Text>}
            <View style={styles.todayRecipeDetailPanel}><Text style={styles.todayRecipeDetailSection}>PREPARACIÓN</Text>{selectedRecipeDetail.instructions?.trim() ? selectedRecipeDetail.instructions.split(/\n+|[.!?]+/).map((step) => step.trim()).filter(Boolean).map((step, index) => <View key={`${selectedRecipeDetail.id}-step-${index}`} style={styles.todayRecipeDetailStep}><Text style={styles.todayRecipeDetailStepNumber}>{String(index + 1).padStart(2, '0')}</Text><Text style={styles.todayRecipeDetailBody}>{step}</Text></View>) : <Text style={styles.todayRecipeDetailBody}>Preparación no disponible para esta receta.</Text>}</View>
            
            
            <Pressable accessibilityRole="button" onPress={(event) => { event.stopPropagation(); openTodayRecipeLog(selectedRecipeDetail!); }} style={styles.todayRecipeAdd}><Text style={styles.todayRecipeAddText}>＋ Añadir receta a {selectedCategory}</Text></Pressable>
          </>}
        </SwipeDismissScrollView></View>
      </Modal>

      <Modal visible={recipeLogMode && recipeToLog !== null} transparent animationType="fade" onRequestClose={closeRecipeLog}>
        <View style={styles.recipeLogBackdrop}>
          {recipeToLog && <ScrollView style={styles.recipeLogScroll} contentContainerStyle={styles.recipeLogInlineCard} keyboardShouldPersistTaps="always" showsVerticalScrollIndicator>
            <View style={styles.modalGrip} />
            <Text style={styles.recipeLogKicker}>AÑADIR RECETA A {selectedCategory.toUpperCase()}</Text>
            <Text style={styles.recipeLogTitle}>{recipeToLog.name}</Text>
            <Text style={styles.recipeLogCaption}>Indica el peso que vas a comer. Los nutrientes se actualizan con la cantidad.</Text>
            <Text style={styles.recipeLogLabel}>CANTIDAD (G)</Text>
            <TextInput value={recipeLogGrams} onChangeText={setRecipeLogGrams} keyboardType="decimal-pad" placeholder="300" placeholderTextColor="#777A70" style={styles.recipeLogInput} />
            <Text style={styles.recipeLogLabel}>MACROS PARA {format(recipeLogAmount)} G</Text>
            <View style={styles.recipeLogPreviewCard}>
              <View style={styles.todayRecipeDetailMacros}>
                <NutritionValue label="kcal" value={format(recipeToLog.calories * recipeLogFactor)} />
                <NutritionValue label="Proteína" value={`${format(recipeToLog.protein * recipeLogFactor)} g`} />
                <NutritionValue label="Carbos" value={`${format(recipeToLog.carbs * recipeLogFactor)} g`} />
                <NutritionValue label="Grasas" value={`${format(recipeToLog.fat * recipeLogFactor)} g`} />
              </View>
              <Text style={styles.recipeLogMicroHeading}>MICROS · ESTIMADOS</Text>
              <View style={styles.recipeLogPreviewMicros}>
                {micronutrientKeys.map((key) => <View key={key} style={styles.recipeLogPreviewMicro}><Text style={styles.recipeLogPreviewMicroName}>{microDisplayName(key)}</Text><Text style={styles.recipeLogPreviewMicroValue}>{format((recipeLogMicros[key] || 0) * recipeLogFactor)} {microDisplayUnit(key)}</Text></View>)}
              </View>
            </View>
            {!!recipeLogError && <Text style={styles.recipeLogError}>{recipeLogError}</Text>}
            <Pressable accessibilityRole="button" onPress={addRecipeToToday} disabled={recipeLogSaving} style={[styles.recipeLogSave, recipeLogSaving && { opacity: 0.6 }]}><Text style={styles.recipeLogSaveText}>{recipeLogSaving ? 'Añadiendo…' : 'Añadir'}</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={closeRecipeLog} style={styles.recipeLogBack}><Text style={styles.recipeLogBackText}>← Volver a la receta</Text></Pressable>
          </ScrollView>}
        </View>
      </Modal>

      <Modal visible={scannerOpen} transparent animationType="fade" onRequestClose={closeScanner}>
        <View style={styles.scannerScreen}>
          <Pressable style={styles.scannerBackdrop} onPress={closeScanner} />
          <SwipeDismissView onSwipeDismiss={closeScanner} style={styles.scannerCard}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              active={scannerOpen}
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
              onBarcodeScanned={onBarcodeScanned}
              onMountError={(event) => setCameraError(event.message)}
            />
            <View style={styles.scannerOverlay}>
              <View style={styles.scannerHeader}>
                <View>
                  <Text style={styles.scannerKicker}>NUTRA  ·  LECTOR</Text>
                  <Text style={styles.scannerTitle}>Escanear alimento</Text>
                </View>
                <Pressable style={styles.scannerCloseButton} onPress={closeScanner}>
                  <Text style={styles.scannerClose}>Cerrar</Text>
                </Pressable>
              </View>
              <View style={styles.scanArea}>
                {cameraError ? (
                  <View style={styles.cameraErrorBox}>
                    <Text style={styles.cameraErrorText}>No se pudo iniciar la cámara. Comprueba el permiso de cámara en los ajustes del iPhone.</Text>
                  </View>
                ) : (
                  <View pointerEvents="none" style={styles.scanGuide}>
                    <View style={[styles.scanCorner, styles.scanCornerTL]} />
                    <View style={[styles.scanCorner, styles.scanCornerTR]} />
                    <View style={[styles.scanCorner, styles.scanCornerBL]} />
                    <View style={[styles.scanCorner, styles.scanCornerBR]} />
                    <View style={styles.scanLine} />
                  </View>
                )}
              </View>
              <View style={styles.scannerBottom}>
                <Text style={styles.scannerHint}>{cameraError ? 'Cierra el lector y comprueba el permiso de cámara.' : 'Centra el código dentro del marco y espera a que enfoque.'}</Text>
                <Pressable style={[styles.scannerFlashButton, torchOn && styles.scannerFlashActive]} onPress={() => setTorchOn((current) => !current)}>
                  <Text style={[styles.scannerFlashIcon, torchOn && styles.scannerFlashActiveText]}>✦</Text>
                  <Text style={[styles.scannerFlashText, torchOn && styles.scannerFlashActiveText]}>{torchOn ? 'Luz encendida' : 'Activar luz'}</Text>
                </Pressable>
              </View>
            </View>
          </SwipeDismissView>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

function NutritionValue({ label, value }: { label: string; value: string }) {
  return <View style={styles.nutritionValue}><Text style={styles.nutritionNumber}>{value}</Text><Text style={styles.nutritionLabel}>{label}</Text></View>;
}

function DetailNutrient({ label, value, color }: { label: string; value: string; color: string }) {
  return <View style={styles.detailMacroTile}><View style={[styles.detailMacroDot, { backgroundColor: color }]} /><Text style={styles.detailMacroValue}>{value}</Text><Text style={styles.detailMacroLabel}>{label}</Text></View>;
}

function RingProgress({ progress, featured = false, overColor }: { progress: number; featured?: boolean; overColor?: string }) {
  const [fill] = useState(() => new Animated.Value(0));
  const normalized = Math.max(0, Math.min(1, progress));
  const ringWidths = [54, 45, 36, 27, 18];
  const ringHeight = 9;
  const stepY = 10;
  const rightAnchor = 51;

  useEffect(() => {
    const animation = Animated.timing(fill, {
      toValue: normalized,
      duration: 850,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [fill, normalized]);

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`Progreso ${Math.round(normalized * 100)} por ciento`} style={styles.staircaseRings}>
      {ringWidths.map((width, index) => {
        const progressOrder = ringWidths.length - index - 1;
        const widthProgress = fill.interpolate({ inputRange: [progressOrder / ringWidths.length, (progressOrder + 1) / ringWidths.length], outputRange: [0, width], extrapolate: 'clamp' });
        const color = overColor || (featured ? '#30351A' : '#E8FF64');
        return (
          <View key={index} style={[styles.ringTrack, featured && styles.ringTrackFeatured, { width, height: ringHeight, left: rightAnchor - width, bottom: index * stepY, borderRadius: ringHeight / 2 }]}>
            <Animated.View style={[styles.ringActive, { width: widthProgress, backgroundColor: color, borderRadius: ringHeight / 2 }]} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 12, paddingBottom: Platform.OS === 'web' ? 148 : 26 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 13 },
  eyebrow: { color: colors.muted, fontSize: 9, letterSpacing: 1.7, fontWeight: '700' },
  greeting: { color: colors.text, fontSize: 32, fontWeight: '700', letterSpacing: -0.8, marginTop: 7 },
  greenText: { color: colors.green },
  avatar: { width: 44, height: 44, borderRadius: 16, backgroundColor: '#22231F', borderWidth: 1, borderColor: '#30312C', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.green, fontSize: 16, fontWeight: '800' },
  streakCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1A1B19', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 23, borderWidth: 1, borderColor: '#30312C' },
  streakIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#282A20', borderWidth: 1, borderColor: '#555936' },
  streakCopy: { flex: 1 },
  streakLabel: { color: '#E8FF64', fontSize: 9, fontWeight: '800', letterSpacing: 1.3 },
  streakSubtitle: { color: '#9B9D94', fontSize: 10, marginTop: 4 },
  streakCountBlock: { alignItems: 'flex-end' },
  streakCount: { color: '#F3F4EE', fontSize: 19, lineHeight: 23, fontWeight: '800' },
  streakDays: { color: '#C6C7C0', fontSize: 10, fontWeight: '600' },
  streakRecord: { color: '#9B9D94', fontSize: 9, marginTop: 2 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11, marginTop: 3 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.25 },
  todayLabel: { color: colors.muted, fontSize: 9, letterSpacing: 1.3, fontWeight: '700' },
  weekHeader: { alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  weekHeading: { color: '#8E9088', fontSize: 9, letterSpacing: 1.3, fontWeight: '700', transform: [{ translateY: -3 }] },
  weekStrip: { width: '100%', flexDirection: 'row', gap: 7, paddingBottom: 22 },
  weekDaySlot: { flex: 1, alignItems: 'center' },
  weekDay: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#1A1B19' },
  weekDayActive: { backgroundColor: '#E8FF64' },
  weekDayNumber: { color: '#E5E6E0', fontSize: 13, fontWeight: '700' },
  weekDayNumberActive: { color: '#202119' },
  weekDayName: { color: '#888A82', fontSize: 9, marginTop: 4 },
  weekDayNameActive: { color: '#30331A', fontWeight: '700' },
  weekDayMark: { width: 15, height: 15, borderRadius: 8, marginTop: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', borderWidth: 1, borderColor: '#777F3A' },
  weekDayMarkChecked: { backgroundColor: '#E8FF64', borderColor: '#E8FF64' },
  weekDayMarkCheck: { color: '#202119', fontSize: 10, lineHeight: 12, fontWeight: '900' },
  metricsPagerFrame: { marginTop: 0, marginBottom: 12 },
  metricsPager: { width: '100%', height: '100%' },
  metricPageTitle: { color: '#85877F', fontSize: 8, fontWeight: '800', letterSpacing: 1.4, marginBottom: 8 },
  metricGrid: { width: '100%', maxWidth: 440, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 7, marginBottom: 8 },
  metricPagerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 3, paddingTop: 7 },
  metricPagerHint: { color: '#85877F', fontSize: 9 },
  metricPagerDots: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  metricPagerDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#4A4C43' },
  metricPagerDotActive: { width: 15, backgroundColor: '#E8FF64' },
  nutrientSwipePage: { paddingTop: 1, paddingBottom: 8, paddingHorizontal: 12 },
  nutrientSwipeHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  nutrientSwipeTitle: { color: '#F3F4EE', fontSize: 17, fontWeight: '800' },
  nutrientSwipeCaption: { color: '#92948A', fontSize: 9, marginTop: 3 },
  nutrientSwipeCount: { color: '#E8FF64', fontSize: 8, fontWeight: '700' },
  nutrientSwipeRow: { backgroundColor: '#1C1D1B', borderRadius: 11, paddingHorizontal: 11, paddingVertical: 5, marginTop: 3, borderWidth: 1, borderColor: '#252623' },
  nutrientSwipeRowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  nutrientSwipeName: { color: '#E7E8E2', fontSize: 10, fontWeight: '700' },
  nutrientSwipeValue: { color: '#F3F4EE', fontSize: 9, fontWeight: '700' },
  nutrientProgressRail: { height: 10, flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 5, marginBottom: 1 },
  nutrientProgressDash: { flex: 1, height: 5, borderRadius: 4, backgroundColor: '#383A33', transform: [{ skewX: '-30deg' }] },
  nutrientProgressDashActive: { height: 6, borderRadius: 4, backgroundColor: '#E8FF64', shadowColor: '#E8FF64', shadowOpacity: 0.35, shadowRadius: 3, elevation: 1 },
  nutrientSwipeReference: { color: '#85877F', fontSize: 7, marginTop: 4 },
  metricTile: { width: '49%', minHeight: 101, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, backgroundColor: '#1C1D1B', borderRadius: 17, padding: 13, borderWidth: 1, borderColor: '#20211F' },
  metricTileCopy: { flex: 1, minWidth: 0 },
  metricTileFeatured: { backgroundColor: '#E8FF64', borderColor: '#E8FF64' },
  metricTitle: { color: '#E1E2DC', fontSize: 12, fontWeight: '500' },
  metricTitleFeatured: { color: '#202119' },
  metricValue: { color: '#F3F4EE', fontSize: 16, fontWeight: '700', letterSpacing: -0.4, marginTop: 9 },
  metricValueFeatured: { color: '#202119', fontSize: 16 },
  metricGoal: { color: '#92948A', fontSize: 11, fontWeight: '500' },
  metricGoalFeatured: { color: '#788044', fontSize: 12, fontWeight: '600' },
  staircaseRings: { width: 54, height: 50, position: 'relative', flexShrink: 0, marginHorizontal: 2, transform: [{ rotate: '-30deg' }] },
  ringTrack: { position: 'absolute', backgroundColor: '#4A4C43', overflow: 'hidden' },
  ringTrackFeatured: { backgroundColor: 'rgba(48,53,26,0.3)' },
  ringActive: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  metricHint: { color: '#85877F', fontSize: 9, marginTop: 5 },
  metricHintFeatured: { color: '#62683C' },
  daySummary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginBottom: 12 },
  daySummaryText: { color: '#92948A', fontSize: 9 },
  daySummaryDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: '#E8FF64' },
  calorieCard: { backgroundColor: '#102746', borderRadius: 25, padding: 21, borderWidth: 1, borderColor: '#25466D', marginBottom: 25, shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 9 }, elevation: 3 },
  cardTopline: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardLabel: { color: '#C6C7C0', fontSize: 9, letterSpacing: 1.7, fontWeight: '800' },
  cardCaption: { color: '#8199B6', fontSize: 10, marginTop: 4 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.11)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 },
  statusDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.mint },
  statusText: { color: colors.mint, fontSize: 8, letterSpacing: 0.8, fontWeight: '700' },
  calorieFocus: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 18 },
  calorieOrbit: { width: 108, height: 108, borderRadius: 54, alignItems: 'center', justifyContent: 'center' },
  calorieOrbitSegment: { position: 'absolute', width: 4, height: 10, borderRadius: 4 },
  calorieOrbitCenter: { alignItems: 'center', justifyContent: 'center' },
  calorieValue: { color: '#F5F9FF', fontSize: 21, fontWeight: '800', letterSpacing: -0.7 },
  orbitUnit: { color: '#9DB5D3', fontSize: 8, letterSpacing: 1.2, fontWeight: '800', marginTop: 1 },
  calorieStats: { flex: 1, minWidth: 0 },
  energyContext: { color: '#93A9C6', fontSize: 8, letterSpacing: 1.2, fontWeight: '800' },
  calorieGoalLarge: { color: '#EFF6FF', fontSize: 21, fontWeight: '800', letterSpacing: -0.6, marginTop: 5 },
  calorieGoalUnit: { color: '#9CB3D0', fontSize: 11, fontWeight: '600' },
  calorieProgressTrack: { height: 5, borderRadius: 5, overflow: 'hidden', backgroundColor: '#293D5A', marginTop: 11, marginBottom: 8 },
  calorieProgressFill: { height: '100%', borderRadius: 5, backgroundColor: '#E8FF64' },
  remaining: { color: '#C6C7C0', fontSize: 10, marginBottom: 4 }, percent: { color: '#E8FF64', fontSize: 9, fontWeight: '700' },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.16)', marginVertical: 17 },
  energyFooter: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  energyNumber: { color: '#F5F9FF', fontSize: 14, fontWeight: '700' },
  energyLabel: { color: '#C6C7C0', fontSize: 8, letterSpacing: 0.9, marginTop: 4 },
  energyDivider: { height: 26, width: 1, backgroundColor: 'rgba(255,255,255,0.2)' },
  energyBadge: { marginLeft: 'auto', backgroundColor: 'rgba(120,183,255,0.15)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7 },
  energyBadgeText: { color: colors.mint, fontSize: 9, fontWeight: '600' },
  dailyGoal: { color: colors.muted, fontSize: 8, letterSpacing: 1.1, fontWeight: '700' },
  macroCard: { backgroundColor: colors.surface, borderRadius: 19, paddingHorizontal: 15, paddingVertical: 3, borderWidth: 1, borderColor: '#30312C', marginBottom: 26 },
  macroRow: { minHeight: 62, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: '#30312C', paddingVertical: 11 },
  macroRowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  macroNameGroup: { flexDirection: 'row', alignItems: 'center' },
  macroDot: { width: 7, height: 7, borderRadius: 4, marginRight: 9 },
  macroLabel: { color: '#C6C7C0', fontSize: 11, fontWeight: '600' },
  macroAmount: { color: colors.text, fontSize: 10, fontWeight: '700' },
  macroGoal: { color: colors.muted, fontWeight: '400' },
  macroTrack: { width: '100%', flexDirection: 'row', gap: 4, height: 7 },
  macroSegment: { flex: 1, height: 7, borderRadius: 4, backgroundColor: '#30312C' },
  mealHeading: { marginBottom: 6, marginTop: 4 },
  mealHeadingSubtitle: { color: colors.muted, fontSize: 11, marginTop: 5 },
  insulinSummary: { marginHorizontal: 12, marginTop: 8, padding: 13, borderRadius: 16, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#41452C' },
  insulinSummaryHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  insulinSummaryTitle: { color: '#F3F4EE', fontSize: 11, fontWeight: '800' },
  insulinSummaryUnit: { color: '#92948A', fontSize: 7, letterSpacing: 0.8, fontWeight: '700' },
  insulinSummaryValue: { color: '#E8FF64', fontSize: 23, fontWeight: '800', marginTop: 6 },
  insulinSummaryNote: { color: '#A6A89F', fontSize: 8, lineHeight: 13, marginTop: 6 },
  insulinSummaryCaution: { color: '#B8A67A', fontSize: 7, lineHeight: 11, marginTop: 8 },
  clinicianPlanSummary: { marginTop: 9, padding: 10, borderRadius: 11, backgroundColor: '#121310', borderWidth: 1, borderColor: '#353630' },
  clinicianPlanSummaryTitle: { color: '#E8FF64', fontSize: 8, fontWeight: '800' },
  clinicianPlanSummaryText: { color: '#D6D8CF', fontSize: 9, lineHeight: 14, marginTop: 5 },
  mealTabsScroll: { width: '100%', maxWidth: '100%', minWidth: 0, flexGrow: 0, flexShrink: 1, alignSelf: 'stretch', overflow: 'visible', marginTop: 0, },
  mealTabs: { width: '100%', maxWidth: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: 3, paddingHorizontal: 1, paddingBottom: 2, paddingTop: 4 },
  mealTabSlot: { flex: 1, flexGrow: 1, flexShrink: 1, flexBasis: 0, width: 0, minWidth: 0, height: 48, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  mealTab: { width: '96%', maxWidth: '96%', minWidth: 0, flexShrink: 1, alignItems: 'center', justifyContent: 'center', height: 32, borderRadius: 14, backgroundColor: '#1C1D1B', borderWidth: 1, borderColor: '#222320', paddingHorizontal: 1 },
  webInput: { fontSize: 16 },
  mealTabActive: { backgroundColor: 'transparent', borderColor: '#E8FF64' },
  mealTabText: { color: '#898B83', fontSize: 9, fontWeight: '500', textAlign: 'center', transform: [{ translateY: -3 }] },
  mealTabTextActive: { color: '#F3F4EE' },
  mealTabMark: { position: 'absolute', top: 38, alignSelf: 'center', width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: '#777F3A', backgroundColor: 'transparent', zIndex: 10, elevation: 10 },
  mealTabMarkChecked: { borderColor: '#E8FF64', backgroundColor: '#E8FF64' },
  mealTabMarkActive: { top: 47, zIndex: 10, elevation: 10 },
  mealCard: { backgroundColor: '#1B1C1A', borderRadius: 19, padding: 0, marginTop: 10, marginBottom: 12, borderWidth: 1, borderColor: '#252623', overflow: 'hidden' },
  mealSummaryHeader: { minHeight: 71, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, backgroundColor: '#292A27', paddingHorizontal: 16, paddingVertical: 14 },
  mealSummaryRdi: { color: '#B5BA85', fontSize: 10, marginTop: 6 },
  mealSummaryMacros: { color: '#C4C5BE', fontSize: 10, textAlign: 'right' },
  emptyMealPanel: { alignItems: 'center', padding: 21 },
  addFirstMeal: { backgroundColor: '#E8FF64', borderRadius: 20, paddingHorizontal: 19, paddingVertical: 12, marginTop: 12 },
  addFirstMealText: { color: '#202119', fontSize: 12, fontWeight: '800' },
  mealCardHeader: { flexDirection: 'row', alignItems: 'center' },
  mealIcon: { width: 39, height: 39, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  mealIconText: { fontSize: 18, fontWeight: '700' },
  mealTitleBlock: { flex: 1 },
  mealTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  mealTime: { color: colors.muted, fontSize: 10, marginTop: 3 },
  mealCalories: { color: colors.muted, fontSize: 10, marginRight: 9 },
  mealAddButton: { width: 33, height: 33, borderRadius: 12, backgroundColor: '#292A25', alignItems: 'center', justifyContent: 'center' },
  mealAddButtonText: { color: colors.green, fontSize: 20, marginTop: -1 },
  emptyMeal: { color: '#9B9D94', fontSize: 11, marginTop: 3 },
  foodList: { paddingHorizontal: 13 },
  loggedMealEntry: { borderTopWidth: 1, borderTopColor: '#343530', paddingVertical: 12 },
  foodRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mealIngredientHint: { color: '#A3A68F', fontSize: 8, marginTop: 4 },
  ingredientsLoading: { alignItems: 'center', gap: 12, paddingVertical: 45 },
  ingredientsLoadingText: { color: '#C4C5BE', fontSize: 13 },
  ingredientsFootnote: { color: '#85877F', fontSize: 10, lineHeight: 15, marginTop: 16 },
  foodDetailPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  foodBullet: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.green },
  foodIconBadge: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22', borderWidth: 1, borderColor: '#3A3D2B' },
  foodIcon: { fontSize: 17 },
  foodCopy: { flex: 1 },
  foodName: { color: '#F0F1EB', fontSize: 12, flex: 1 },
  foodDetail: { color: '#A3A68F', fontSize: 9, marginTop: 5 },
  mealIngredients: { marginTop: 6, gap: 2 },
  mealIngredientText: { color: '#C4C5BE', fontSize: 9, lineHeight: 13 },
  foodGrams: { color: '#ECEDE7', fontSize: 10, fontWeight: '700' },
  addMealInline: { alignItems: 'center', borderTopWidth: 1, borderTopColor: '#343530', paddingVertical: 13 },
  addMealInlineText: { color: '#E8FF64', fontSize: 12, fontWeight: '700' },
  todayRecipesSection: { paddingHorizontal: 13, paddingTop: 12, paddingBottom: 14, borderTopWidth: 1, borderTopColor: '#343530' },
  todayRecipesHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  todayRecipeSuggestionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  todayPlanFitText: { color: '#A3A68F', fontSize: 8, lineHeight: 13, marginTop: 8, paddingHorizontal: 2 },
  todayRecipesHeadingCopy: { flex: 1 },
  todayRecipesTitle: { color: '#F3F4EE', fontSize: 14, fontWeight: '800' },
  todayRecipeNutritionToggle: { marginTop: 9, padding: 10, borderRadius: 14, backgroundColor: '#20211E', borderWidth: 1, borderColor: '#353630', flexDirection: 'row', alignItems: 'center', gap: 11 },
  todayRecipeThumbnail: { width: 58, height: 58, borderRadius: 11, backgroundColor: '#292B22' },
  todayRecipeThumbnailFallback: { width: 58, height: 58, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' },
  todayRecipeCompactCopy: { flex: 1, gap: 6 },
  todayRecipeMiniMacros: { color: '#A3A68F', fontSize: 8, lineHeight: 11, fontWeight: '600' },
  todayRecipeExpandedImageFallbackText: { color: '#92948A', fontSize: 8, letterSpacing: 1.1, fontWeight: '700' },
  todayRecipesSubtitle: { color: '#92948A', fontSize: 9, marginTop: 4 },
  todayRecipesMark: { color: '#E8FF64', fontSize: 19, paddingHorizontal: 5 },
  todayRecipeCard: { backgroundColor: '#20211E', borderRadius: 17, borderWidth: 1, borderColor: '#353630', padding: 11, marginBottom: 9 },
  todayRecipeTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  todayRecipeImage: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#292B22' },
  todayRecipeCopy: { flex: 1 },
  todayRecipeTitleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 5 },
  todayRecipeName: { color: '#F3F4EE', flex: 1, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  todayRecipeBadge: { borderRadius: 8, backgroundColor: '#30351A', borderWidth: 1, borderColor: '#68713B', paddingHorizontal: 6, paddingVertical: 3 },
  todayRecipeBadgeText: { color: '#E8FF64', fontSize: 6, fontWeight: '800', letterSpacing: 0.6 },
  todayRecipeSlot: { color: '#A2A58F', fontSize: 7, fontWeight: '800', letterSpacing: 0.7, marginTop: 5 },
  todayRecipeMacros: { flexDirection: 'row', gap: 5, marginTop: 10 },
  todayRecipeMacro: { flex: 1, minWidth: 0, backgroundColor: '#292A27', borderRadius: 10, paddingVertical: 7, paddingHorizontal: 5 },
  todayRecipeMacroValue: { color: '#E6E8DC', fontSize: 8, fontWeight: '700' },
  todayRecipeMacroLabel: { color: '#85877F', fontSize: 6, letterSpacing: 0.3, marginTop: 3 },
  todayRecipeMicros: { color: '#B8BAAE', fontSize: 8, lineHeight: 13, marginTop: 9 },
  todayRecipeViewLink: { color: '#E8FF64', fontSize: 8, fontWeight: '800', marginTop: 8 },
  todayRecipeDetailHero: { height: 190, borderRadius: 19, overflow: 'hidden', marginBottom: 13, backgroundColor: '#292A27' },
  todayRecipeDetailImageFallback: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292A27' },
  todayRecipeDetailImage: { width: '100%', height: '100%' },
  todayRecipeDetailShade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.38)' },
  todayRecipeDetailClose: { position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(18,19,16,0.8)' },
  todayRecipeDetailTitle: { position: 'absolute', left: 15, right: 15, bottom: 15 },
  todayRecipeDetailName: { color: '#FFFFFF', fontSize: 20, lineHeight: 25, fontWeight: '800', marginTop: 5 },
  todayRecipeDetailMacros: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, paddingVertical: 11, paddingHorizontal: 9, backgroundColor: '#222320', borderRadius: 15, borderWidth: 1, borderColor: '#353630' },
  todayRecipeDetailMicros: { color: '#AEB4A3', fontSize: 8, lineHeight: 14, marginTop: 9 },
  recipeMicrosGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 7, marginTop: 2 },
  recipeMicroCard: { width: '30%', minHeight: 36, justifyContent: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 6, borderRadius: 10, backgroundColor: '#292A27', borderWidth: 1, borderColor: '#353630' },
  recipeMicroName: { color: '#85877F', fontSize: 7, letterSpacing: 0.25, fontWeight: '700' },
  recipeMicroAmount: { color: '#E6E8DC', fontSize: 8, fontWeight: '800' },
  recipeMicrosEmpty: { color: '#AEB0A6', fontSize: 9, lineHeight: 14, paddingVertical: 12 },
  recipeLogBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  recipeLogScroll: { zIndex: 2, width: '100%', maxWidth: 430, height: '78%', maxHeight: '78%', flexGrow: 0, flexShrink: 1, alignSelf: 'center', transform: [{ translateY: 44 }], borderRadius: 28, overflow: 'hidden', backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630' },
  recipeLogInlineCard: { padding: 21, paddingBottom: 26 },
  recipeLogPreviewCard: { backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630', borderRadius: 15, padding: 11, marginTop: 1 },
  recipeLogMicroHeading: { color: '#E8FF64', fontSize: 9, letterSpacing: 0.8, fontWeight: '800', marginTop: 12, marginBottom: 7 },
  recipeLogPreviewMicros: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 7 },
  recipeLogPreviewMicro: { width: '48%', flexDirection: 'row', justifyContent: 'space-between', gap: 5 },
  recipeLogPreviewMicroName: { flex: 1, color: '#A8AAA2', fontSize: 10 },
  recipeLogPreviewMicroValue: { color: '#E8FF64', fontSize: 10, fontWeight: '700' },
  recipeLogBack: { alignItems: 'center', paddingVertical: 11, marginTop: 6 },
  recipeLogBackText: { color: '#A8AAA2', fontSize: 11, fontWeight: '700' },
  recipeLogKicker: { color: '#E8FF64', fontSize: 9, letterSpacing: 1.2, fontWeight: '800' },
  recipeLogTitle: { color: '#F3F4EE', fontSize: 20, fontWeight: '800', marginTop: 6 },
  recipeLogCaption: { color: '#A8AAA2', fontSize: 12, lineHeight: 18, marginTop: 6, marginBottom: 8 },
  recipeLogLabel: { color: '#C6C7C0', fontSize: 9, letterSpacing: 1, fontWeight: '700', marginBottom: 6, marginTop: 11 },
  recipeLogInput: { backgroundColor: '#121310', color: '#F3F4EE', borderWidth: 1, borderColor: '#353630', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  recipeLogError: { color: '#FF9A8B', fontSize: 11, marginTop: 10 },
  recipeLogSave: { alignItems: 'center', justifyContent: 'center', borderRadius: 16, paddingVertical: 13, marginTop: 15, backgroundColor: '#E8FF64' },
  recipeLogSaveText: { color: '#202119', fontSize: 13, fontWeight: '800' },
  todayRecipeAdd: { alignItems: 'center', borderRadius: 11, backgroundColor: '#E8FF64', paddingVertical: 10, marginTop: 12 },
  todayRecipeAddText: { color: '#202119', fontSize: 10, fontWeight: '800' },
  recipeNutritionSwipe: { width: '100%', marginTop: 11, flexGrow: 0, flexShrink: 0, overflow: 'scroll' },
  recipeNutritionSwipeContent: { alignItems: 'stretch' },
  recipeNutritionSwipeSlot: { paddingHorizontal: 6 },
  recipeNutritionSwipePage: { flex: 1, minHeight: 138, justifyContent: 'center', padding: 12, borderRadius: 16, backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630' },
  recipeNutritionSwipeHint: { color: '#92948A', fontSize: 8, fontWeight: '600', marginTop: 10, textAlign: 'right' },
  recipeIngredientList: { gap: 6 },
  recipeIngredientLine: { color: '#D4D6CD', fontSize: 10, lineHeight: 15 },
  todayRecipeDetailPanel: { backgroundColor: '#222320', borderRadius: 16, borderWidth: 1, borderColor: '#353630', padding: 13, marginTop: 11 },
  todayRecipeDetailSection: { color: '#E8FF64', fontSize: 8, fontWeight: '800', letterSpacing: 1, marginBottom: 9 },
  todayRecipeDetailBody: { flex: 1, color: '#D4D6CD', fontSize: 10, lineHeight: 16 },
  todayRecipeDetailStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#30312C' },
  todayRecipeDetailStepNumber: { color: '#E8FF64', fontSize: 9, fontWeight: '800', paddingTop: 2 },
  todayRecipeEmpty: { color: '#92948A', fontSize: 9, lineHeight: 14, paddingVertical: 12 },
  dayMacroRecommendation: { backgroundColor: '#25271F', borderRadius: 13, borderWidth: 1, borderColor: '#404333', padding: 11, marginTop: 2 },
  dayMacroRecommendationTitle: { color: '#E8FF64', fontSize: 7, fontWeight: '800', letterSpacing: 0.8 },
  dayMacroRecommendationText: { color: '#C4C6B9', fontSize: 8, lineHeight: 13, marginTop: 5 },
  foodCalories: { color: colors.muted, fontSize: 9 },
  removeFood: { color: colors.muted, fontSize: 19, paddingLeft: 4 },
  waterCard: { backgroundColor: '#191A18', borderRadius: 22, padding: 19, marginTop: 12, marginBottom: 15, borderWidth: 1, borderColor: '#2C2E29' },
  waterTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 17 },
  waterTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  waterSubtitle: { color: '#92958D', fontSize: 10, marginTop: 4 },
  waterAmount: { flexDirection: 'row', alignItems: 'baseline', marginLeft: 'auto' },
  waterNumber: { color: '#ECFF78', fontSize: 15, fontWeight: '800' },
  waterUnit: { color: '#A5A79D', fontSize: 9 },
  waterGlasses: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', columnGap: 8, rowGap: 10, marginBottom: 15 },
  waterGlassButton: { width: 46, alignItems: 'center', gap: 6, paddingVertical: 7, borderRadius: 14, backgroundColor: '#222320', borderWidth: 1, borderColor: '#2C2E29' },
  waterGlassButtonFilled: { backgroundColor: '#292C20', borderColor: '#777F3A' },
  waterGlassCup: { width: 25, height: 34, borderWidth: 1.5, borderColor: '#62655B', borderTopWidth: 2, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: '#1B1C19' },
  waterGlassCupFilled: { borderColor: '#E8FF64' },
  waterGlassLiquid: { position: 'absolute', bottom: 0, width: '100%', backgroundColor: '#E8FF64', borderTopLeftRadius: 7, borderTopRightRadius: 7 },
  waterGlassShine: { position: 'absolute', left: 4, top: 6, width: 3, height: 11, borderRadius: 3, backgroundColor: 'rgba(244,255,187,0.62)' },
  waterGlassNumber: { color: '#85877F', fontSize: 8, fontWeight: '700' },
  waterGlassNumberFilled: { color: '#E8FF64' },
  waterGlassPlus: { position: 'absolute', alignSelf: 'center', top: 7, color: '#E8FF64', fontSize: 13, fontWeight: '900' },
  waterHint: { color: '#777A70', fontSize: 8, marginTop: 9 },
  waterTrack: { height: 4, backgroundColor: '#30312C', borderRadius: 5, overflow: 'hidden' },
  waterFill: { height: '100%', backgroundColor: '#E8FF64', borderRadius: 5 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.84)', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  modalKeyboardArea: { flex: 1, justifyContent: 'center' },
  modalScroll: { width: '100%', height: '88%', maxHeight: '88%', flexGrow: 0, flexShrink: 1, alignSelf: 'center', borderRadius: 28, overflow: 'hidden', backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630', shadowColor: '#000000', shadowOpacity: 0.45, shadowRadius: 26, elevation: 18 },
  mealFormScroll: Platform.OS === 'web' ? { overflow: 'scroll' } : {},
  detailModalScroll: { zIndex: 1, width: '100%', height: '88%', maxHeight: '88%', flexGrow: 0, flexShrink: 1, alignSelf: 'center', borderRadius: 28, overflow: 'hidden', backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630', shadowColor: '#000000', shadowOpacity: 0.45, shadowRadius: 26, elevation: 18 },
  detailModalCard: { flexGrow: 1, backgroundColor: '#1A1B19', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 28 },
  detailTitleBlock: { maxWidth: 220 },
  detailCaloriesCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#292B22', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 15, marginTop: 8, borderWidth: 1, borderColor: '#41452C' },
  detailEyebrow: { color: '#9B9D94', fontSize: 8, letterSpacing: 1.25, fontWeight: '700' },
  detailCalories: { color: '#E8FF64', fontSize: 27, fontWeight: '800', letterSpacing: -0.8, marginTop: 4 },
  detailCaloriesUnit: { color: '#C8D28A', fontSize: 12, fontWeight: '600' },
  detailPortion: { alignItems: 'flex-end', gap: 5 },
  detailPortionValue: { color: '#F3F4EE', fontSize: 15, fontWeight: '700' },
  detailSectionTitle: { color: '#F3F4EE', fontSize: 13, fontWeight: '700', marginTop: 18, marginBottom: 9 },
  detailMacroGrid: { flexDirection: 'row', gap: 8 },
  detailMacroTile: { flex: 1, minHeight: 76, justifyContent: 'center', backgroundColor: '#222320', borderRadius: 15, paddingHorizontal: 10, paddingVertical: 11, borderWidth: 1, borderColor: '#30312C' },
  detailMacroDot: { width: 6, height: 6, borderRadius: 4, marginBottom: 8 },
  detailMacroValue: { color: '#F3F4EE', fontSize: 14, fontWeight: '700' },
  detailMacroLabel: { color: '#9B9D94', fontSize: 8, marginTop: 4 },
  detailMicroList: { backgroundColor: '#222320', borderRadius: 15, paddingHorizontal: 13, borderWidth: 1, borderColor: '#30312C' },
  detailMicroRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#30312C' },
  detailMicroLabel: { color: '#B8BAB2', fontSize: 10 },
  detailMicroValue: { color: '#E8FF64', fontSize: 10, fontWeight: '600' },
  detailEmpty: { color: '#9B9D94', backgroundColor: '#222320', borderRadius: 14, padding: 13, fontSize: 10, lineHeight: 15 },
  healthCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#202119', borderRadius: 16, padding: 13, marginTop: 17, borderWidth: 1, borderColor: '#41452C' },
  healthScore: { width: 52, height: 52, borderRadius: 17, backgroundColor: '#E8FF64', alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  healthScoreNumber: { color: '#1A1B19', fontSize: 21, fontWeight: '800' },
  healthScoreOutOf: { color: '#4F5631', fontSize: 9, fontWeight: '700', alignSelf: 'flex-end', marginBottom: 12 },
  healthCopy: { flex: 1, gap: 5 },
  healthReason: { color: '#D5D7CC', fontSize: 10, lineHeight: 15 },
  detailDisclaimer: { color: '#777A70', fontSize: 8, lineHeight: 12, marginTop: 9, textAlign: 'center' },
  modalCard: { backgroundColor: '#1A1B19', borderRadius: 28, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12 },
  modalGrip: { width: 38, height: 4, borderRadius: 3, alignSelf: 'center', backgroundColor: '#52544B', marginBottom: 19 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  modalMark: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#25261F', borderWidth: 1, borderColor: '#777F3A', alignItems: 'center', justifyContent: 'center' },
  modalMarkText: { color: '#E8FF64', fontSize: 20, fontWeight: '700' },
  modalEyebrow: { color: '#9B9D94', fontSize: 8, letterSpacing: 1.4, fontWeight: '700', marginBottom: 3 },
  modalTitle: { color: '#F3F4EE', fontSize: 20, fontWeight: '700', letterSpacing: -0.4 },
  modalSubtitle: { color: '#E8FF64', fontSize: 10, fontWeight: '600', marginTop: 3 },
  modalCloseButton: { width: 36, height: 36, borderRadius: 13, backgroundColor: '#242521', borderWidth: 1, borderColor: '#353630', alignItems: 'center', justifyContent: 'center' },
  modalClose: { color: '#C6C7C0', fontSize: 16, padding: 4 },
  searchTabs: { flexDirection: 'row', backgroundColor: '#121310', borderWidth: 1, borderColor: '#30312C', borderRadius: 15, padding: 4, marginBottom: 10 },
  searchTab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 3 },
  searchTabActive: { backgroundColor: '#3A3D28', shadowColor: '#000000', shadowOpacity: 0.2, shadowRadius: 5, elevation: 1 },
  searchTabIcon: { color: '#E8FF64', fontSize: 17, lineHeight: 19, fontWeight: '700' },
  dishTabIcon: { fontSize: 19, lineHeight: 25, includeFontPadding: false },
  searchTabText: { color: '#F3F4EE', fontSize: 9, fontWeight: '700' },
  inputLabel: { color: '#C6C7C0', fontSize: 9, letterSpacing: 1, fontWeight: '700', marginBottom: 5, marginTop: 10 },
  input: { fontFamily: 'Inter_400Regular', backgroundColor: '#121310', color: '#F3F4EE', borderWidth: 1, borderColor: '#353630', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13, fontSize: 14 },
  dishDescriptionInput: { minHeight: 88, fontFamily: 'Inter_400Regular', backgroundColor: '#121310', color: '#F3F4EE', borderWidth: 1, borderColor: '#353630', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, lineHeight: 22 },
  dishPhotoTools: { marginTop: 10, gap: 9 },
  dishPhotoButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: '#515448', backgroundColor: '#20211E', paddingHorizontal: 14, paddingVertical: 11 },
  dishPhotoButtonText: { color: '#E8FF64', fontSize: 11, fontWeight: '800' },
  dishPhotoPreview: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 13, backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630' },
  dishPhotoThumbnail: { width: 52, height: 52, borderRadius: 9, backgroundColor: '#121310' },
  dishPhotoReady: { flex: 1, color: '#C6C7C0', fontSize: 10 },
  dishPhotoRemove: { paddingHorizontal: 9, paddingVertical: 8 },
  dishPhotoRemoveText: { color: '#FFB1A5', fontSize: 10, fontWeight: '700' },
  dishIngredientsPanel: { backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 10, marginTop: 12 },
  dishIngredientsTitle: { color: '#E8FF64', fontSize: 9, letterSpacing: 1, fontWeight: '700', marginBottom: 5 },
  dishIngredientRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#353630' },
  dishIngredientName: { flex: 1, color: '#F3F4EE', fontSize: 11 },
  dishIngredientAmount: { color: '#C4C5BE', fontSize: 10, textAlign: 'right' },
  dishEstimateNote: { color: '#9B9D94', fontSize: 9, lineHeight: 13, marginTop: 8 },
  dishUnknown: { color: '#E7B87B', fontSize: 9, lineHeight: 13, marginTop: 7 },
  dishRecommendation: { color: '#D5D7CC', fontSize: 10, lineHeight: 15, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#353630' },
  dishMicrosPanel: { backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 10, marginBottom: 10 },
  dishMicrosGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 7, marginTop: 5 },
  dishMicroItem: { width: '48%', color: '#D5D7CC', fontSize: 10 },
  amountHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 },
  amountHint: { color: '#9B9D94', fontSize: 9, marginTop: 1 },
  gramInputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121310', borderWidth: 1, borderColor: '#353630', borderRadius: 11, paddingHorizontal: 7, width: 72, minWidth: 72, justifyContent: 'center' },
  gramInput: { fontFamily: 'Inter_700Bold', color: '#F3F4EE', minWidth: 32, width: 36, textAlign: 'right', paddingVertical: 6, fontSize: 13, fontWeight: '700' },
  gramUnit: { color: '#E8FF64', fontSize: 11, fontWeight: '700', marginLeft: 4 },
  searchButton: { backgroundColor: '#292B22', borderWidth: 1, borderColor: '#777F3A', borderRadius: 13, padding: 12, alignItems: 'center', marginTop: 8 },
  searchButtonText: { color: '#E8FF64', fontSize: 11, fontWeight: '700' },
  resultRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 13, paddingVertical: 10, marginTop: 5, borderRadius: 13, backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630' },
  resultName: { color: '#F3F4EE', fontSize: 13, lineHeight: 18, flex: 1, fontWeight: '600' },
  resultCalories: { color: '#B8BAAF', fontSize: 11, textAlign: 'right' },
  selectedFood: { color: '#F3F4EE', backgroundColor: '#292B22', borderWidth: 1, borderColor: '#777F3A', borderRadius: 12, padding: 11, fontSize: 11, fontWeight: '700', marginTop: 13 },
  selectedFoodDetail: { color: '#B4B5AC', fontSize: 9, fontWeight: '400' },
  nutritionPreview: { flexDirection: 'row', backgroundColor: '#121310', borderRadius: 15, paddingVertical: 11, marginTop: 10, marginBottom: 10, borderWidth: 1, borderColor: '#30312C' },
  nutritionValue: { flex: 1, alignItems: 'center' },
  nutritionNumber: { color: '#F3F4EE', fontSize: 11, fontWeight: '700' },
  nutritionLabel: { color: '#9B9D94', fontSize: 9, marginTop: 4 },
  saveButton: { backgroundColor: '#E8FF64', borderRadius: 14, padding: 13, alignItems: 'center', marginTop: 2 },
  saveButtonText: { color: '#1A1B19', fontSize: 13, fontWeight: '800' },
  modalStatus: { color: '#E8FF64', fontSize: 11, textAlign: 'center', marginTop: 10 },
  modalHint: { color: '#9B9D94', fontSize: 9, lineHeight: 13, textAlign: 'center', marginTop: 7 },
  scannerScreen: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scannerBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.58)' },
  scannerCard: { width: '88%', maxWidth: 400, height: '60%', maxHeight: 500, minHeight: 360, borderRadius: 26, overflow: 'hidden', backgroundColor: '#10110F', borderWidth: 1, borderColor: 'rgba(232,255,100,0.24)' },
  scannerOverlay: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 18, paddingBottom: 18, backgroundColor: 'rgba(8,9,7,0.24)' },
  scannerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9 },
  scannerKicker: { color: '#E8FF64', fontSize: 8, letterSpacing: 2, fontWeight: '700', marginBottom: 5 },
  scannerTitle: { color: '#F5F9FF', fontSize: 19, fontWeight: '700', letterSpacing: -0.3 },
  scannerCloseButton: { backgroundColor: 'rgba(26,27,25,0.92)', borderWidth: 1, borderColor: 'rgba(232,255,100,0.24)', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  scannerClose: { color: '#F3F4EE', fontSize: 11, fontWeight: '700' },
  scanArea: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scanGuide: { width: '90%', height: 154, borderColor: 'rgba(232,255,100,0.62)', borderWidth: 1, borderRadius: 20, justifyContent: 'center', overflow: 'visible', backgroundColor: 'rgba(16,17,15,0.14)' },
  scanCorner: { position: 'absolute', width: 25, height: 25, borderColor: '#E8FF64' },
  scanCornerTL: { left: -1, top: -1, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: 13 },
  scanCornerTR: { right: -1, top: -1, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 13 },
  scanCornerBL: { left: -1, bottom: -1, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 13 },
  scanCornerBR: { right: -1, bottom: -1, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 13 },
  scanLine: { height: 2, width: '100%', backgroundColor: '#E8FF64', shadowColor: '#E8FF64', shadowOpacity: 0.9, shadowRadius: 9, elevation: 8 },
  cameraErrorBox: { marginHorizontal: 22, padding: 16, borderRadius: 16, backgroundColor: 'rgba(26,27,25,0.96)' },
  cameraErrorText: { color: '#F5F9FF', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  scannerBottom: { alignItems: 'center', gap: 12 },
  scannerHint: { color: '#F3F4EE', textAlign: 'center', paddingHorizontal: 13, paddingVertical: 11, fontSize: 10, fontWeight: '500', backgroundColor: 'rgba(26,27,25,0.9)', borderWidth: 1, borderColor: 'rgba(232,255,100,0.2)', borderRadius: 14 },
  scannerFlashButton: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(26,27,25,0.9)', borderWidth: 1, borderColor: 'rgba(232,255,100,0.22)', borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10 },
  scannerFlashActive: { backgroundColor: '#E8FF64', borderColor: '#E8FF64' },
  scannerFlashActiveText: { color: colors.forest },
  scannerFlashIcon: { color: '#E8FF64', fontSize: 14 },
  scannerFlashText: { color: '#F5F9FF', fontSize: 10, fontWeight: '700' },
});
