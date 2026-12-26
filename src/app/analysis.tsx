import { useCallback, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from '../components/nutra-file-system';
import { useFocusEffect, useRouter } from 'expo-router';
import { NutraRefreshScrollView } from '../components/NutraRefreshScrollView';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';
import { getNutraFilePath, writeNutraFile } from '../components/auth-session';
import { calculateDailyMacroGoals, defaultMicronutrientTargets, micronutrientTargetsFor, type NutritionSex } from '../data/nutritionGoals';

type Nutrients = Partial<Record<'vitaminA' | 'vitaminC' | 'vitaminD' | 'vitaminE' | 'vitaminB12' | 'calcium' | 'iron' | 'potassium' | 'magnesium' | 'zinc', number | null>>;
type AnalyzedMeal = {
  id?: string;
  name: string;
  category?: string;
  grams?: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  micronutrients?: Nutrients;
};
type SavedData = {
  day?: string;
  meals?: AnalyzedMeal[];
  selectedDate?: string;
  mealHistory?: Record<string, AnalyzedMeal[]>;
  water?: number;
  waterHistory?: Record<string, number>;
  checkIns?: string[];
  bestStreak?: number;
};
type ProfileData = { age?: number; biologicalSex?: NutritionSex; heightCm?: number; weightKg?: number; weightHistory?: Record<string, number>; activityLevel?: 'sedentary' | 'light' | 'moderate' | 'high'; intention?: string; macroGoals?: Partial<typeof targets>; measurementSystem?: 'metric' | 'imperial' };
type NutrientKey = keyof Nutrients;
type Nutrient = { key: NutrientKey; name: string; unit: string; reference: number; suggestion: string };

const nutrientDefinitions: Omit<Nutrient, 'reference'>[] = [
  { key: 'vitaminA', name: 'Vitamina A', unit: 'µg', suggestion: 'verduras de hoja verde, zanahoria o camote' },
  { key: 'vitaminC', name: 'Vitamina C', unit: 'mg', suggestion: 'cítricos, pimiento o fruta fresca' },
  { key: 'vitaminD', name: 'Vitamina D', unit: 'µg', suggestion: 'pescado graso, huevo o alimentos fortificados' },
  { key: 'vitaminE', name: 'Vitamina E', unit: 'mg', suggestion: 'semillas, nueces o aguacate' },
  { key: 'vitaminB12', name: 'Vitamina B12', unit: 'µg', suggestion: 'pescado, huevo o lácteos' },
  { key: 'calcium', name: 'Calcio', unit: 'mg', suggestion: 'yogur, leche o tofu con calcio' },
  { key: 'iron', name: 'Hierro', unit: 'mg', suggestion: 'legumbres, semillas o carne' },
  { key: 'potassium', name: 'Potasio', unit: 'mg', suggestion: 'frijoles, papa, plátano o verduras' },
  { key: 'magnesium', name: 'Magnesio', unit: 'mg', suggestion: 'legumbres, granos integrales o semillas' },
  { key: 'zinc', name: 'Zinc', unit: 'mg', suggestion: 'legumbres, semillas, carne o lácteos' },
];
const targets = { calories: 2100, protein: 140, carbs: 210, fat: 65 };
const dayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const format = (value: number) => Number(value || 0).toLocaleString('es-MX', { maximumFractionDigits: 1 });
const normalize = (value: string) => value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

function rateFood(name: string) {
  const food = normalize(name);
  if (/^agua(?: mineral| con gas)?$/.test(food)) return { score: 10, note: 'Agua sin calorías ni azúcares añadidos.' };
  if (/vino|cerveza|licor|sidra|vermut|sangria/.test(food)) return { score: 2, note: 'Bebida alcohólica; suele convenir limitarla.' };
  if (/caramelo|golosina|refresco|coca|cola|bebida energetica|monster|red bull/.test(food)) return { score: 2, note: 'Producto azucarado; considera la frecuencia y la porción.' };
  if (/chocolate|galleta|pastel|helado|dulce/.test(food)) return { score: 3, note: 'Alimento dulce; la porción y la frecuencia influyen.' };
  if (/manzana|pera|limon|naranja|fresa|mango|uva|platano|banana|papaya|melon|sandia|pina|durazno|ciruela|brocoli|zanahoria|espinaca|lechuga|tomate|jitomate|pepino|cebolla|coliflor|verdura|fruta/.test(food)) return { score: 9, note: 'Fruta o verdura que suma variedad al día.' };
  if (/lenteja|frijol|garbanzo|legumbre|soya|soja/.test(food)) return { score: 9, note: 'Legumbre: aporta proteína vegetal y variedad.' };
  if (/salmon|atun|pescado|camaron|merluza|bacalao|sardina|trucha/.test(food)) return { score: 8, note: 'Pescado o marisco, fuente de proteína.' };
  if (/pollo|pavo|pechuga/.test(food)) return { score: 8, note: 'Fuente de proteína; la preparación también cuenta.' };
  if (/avena|integral|quinoa|arroz integral|pan integral/.test(food)) return { score: 8, note: 'Cereal integral que aporta variedad.' };
  return { score: 6, note: 'Valoración general; el registro no siempre incluye fibra, sodio o azúcares.' };
}

type TrendDay = { key: string; date: Date; meals: AnalyzedMeal[]; calories: number; protein: number; carbs: number; fat: number; rating: number; weightKg?: number };
type Period = 'month' | 'sixMonth' | 'year' | 'always';
const periodDays: Partial<Record<Period, number>> = { month: 30, sixMonth: 180, year: 365 };
function trendDayKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }

function TrendChart({ title, caption, days, selectedKey, onSelect, series, maxValue, period, axisUnit }: {
  title: string; caption: string; days: TrendDay[]; selectedKey: string; onSelect: (key: string) => void;
  series: { key: keyof TrendDay; label: string; color: string }[]; maxValue: number; minValue?: number; period: Period; axisUnit: string;
}) {
  const axisWidth = 48;
  const min = minValue ?? 0;
  const range = Math.max(1, maxValue - min);
  const pointGap = period === 'month' ? 13 : period === 'sixMonth' ? 7 : period === 'year' ? 7 : 5;
  const graphHeight = 112;
  const graphWidth = axisWidth + Math.max(280 - axisWidth, days.length * pointGap);
  const tickLabel = (day: TrendDay) => {
    if (period === 'year' || period === 'always' || period === 'sixMonth') return day.date.getDate() === 1 ? day.date.toLocaleDateString('es-MX', { month: 'short', ...(period === 'always' ? { year: '2-digit' } : {}) }).replace('.', '') : '';
    return day.date.getDate() % 5 === 0 || day.key === selectedKey ? String(day.date.getDate()) : '';
  };
  return <View style={styles.sectionCard}>
    {!!title && <Text style={styles.sectionTitle}>{title}</Text>}{!!caption && <Text style={styles.sectionCaption}>{caption}</Text>}
    <View style={styles.legend}>{series.map((item) => <View key={item.key} style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: item.color }]} /><Text style={styles.legendText}>{item.label}</Text></View>)}</View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trendScroll}>
      <View style={{ width: graphWidth, height: 145 }}>
        <Text style={styles.axisUnit}>{axisUnit}</Text>
        {[0, 1, 2, 3].map((line) => {
          const tickValue = min + range * (1 - line / 3);
          const top = 5 + line * (graphHeight / 3);
          return <View key={line} style={[styles.gridLine, { top, left: axisWidth }]}><Text numberOfLines={1} adjustsFontSizeToFit style={styles.axisTick}>{format(tickValue)}</Text></View>;
        })}
        {series.map((item) => {
          const points = days.map((day, index) => ({
            day,
            x: axisWidth + index * pointGap + pointGap / 2,
            value: day[item.key],
            y: graphHeight - Math.max(0, Math.min(1, ((Number(day[item.key]) || 0) - min) / range)) * graphHeight + 5,
          }));
          return <View key={item.key} pointerEvents="none" style={StyleSheet.absoluteFill}>
            {points.slice(0, -1).map((point, index) => {
              const next = points[index + 1];
              if (typeof point.value !== 'number' || typeof next.value !== 'number') return null;
              const dx = next.x - point.x; const dy = next.y - point.y;
              const length = Math.sqrt(dx * dx + dy * dy);
              const angle = `${Math.atan2(dy, dx)}rad`;
              return <View key={`${point.day.key}-line`} style={[styles.trendLineSegment, { left: (point.x + next.x - length) / 2, top: (point.y + next.y) / 2, width: length, backgroundColor: item.color, transform: [{ rotate: angle }] }]} />;
            })}
            {points.filter((point) => typeof point.value === 'number').map((point) => <View key={`${point.day.key}-point`} style={[styles.trendPoint, { left: point.x - 4, top: point.y - 4, borderColor: item.color }]} />)}
          </View>;
        })}
        {days.map((day, index) => <Pressable key={day.key} onPress={() => onSelect(day.key)} style={[styles.trendTapTarget, { left: axisWidth + index * pointGap, width: pointGap, height: graphHeight + 28 }]}><Text style={[styles.tickLabel, day.key === selectedKey && styles.tickLabelActive]} numberOfLines={1}>{tickLabel(day)}</Text></Pressable>)}
      </View>
    </ScrollView>
    <Text style={styles.trendSelected}>{new Date(`${selectedKey}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} · {series.map((item) => { const value = days.find((day) => day.key === selectedKey)?.[item.key]; return `${item.label} ${typeof value === 'number' ? format(value) : '—'}`; }).join('  ·  ')}</Text>
    <View style={styles.trendAverages}>
      <Text style={styles.trendAverageLabel}>MEDIA DEL PERIODO</Text>
      {series.map((item) => {
        const values = days.flatMap((day) => {
          const value = day[item.key];
          const hasData = item.key === 'weightKg' ? typeof value === 'number' : day.meals.length > 0;
          return hasData && typeof value === 'number' && Number.isFinite(value) ? [value] : [];
        });
        const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
        const unit = item.key === 'weightKg' ? axisUnit : item.key === 'calories' ? 'kcal' : item.key === 'rating' ? '/10' : 'g';
        return <Text key={item.key} style={styles.trendAverageValue}>{item.label}: {average === null ? '—' : `${format(average)} ${unit}`}</Text>;
      })}
    </View>
  </View>;
}

function calculateStreak(checkIns: string[]) {
  const recorded = new Set(checkIns);
  const cursor = new Date(); cursor.setHours(12, 0, 0, 0);
  let count = 0;
  while (recorded.has(trendDayKey(cursor))) { count += 1; cursor.setDate(cursor.getDate() - 1); }
  return count;
}

export default function AnalysisScreen() {
  const router = useRouter();
  const fontsLoaded = useNutraFonts();
  const [pullRefreshKey, setPullRefreshKey] = useState(0);
  const [meals, setMeals] = useState<AnalyzedMeal[]>([]);
  const [selectedDay, setSelectedDay] = useState(dayKey());
  const [mealHistory, setMealHistory] = useState<Record<string, AnalyzedMeal[]>>({});
  const [weightHistory, setWeightHistory] = useState<Record<string, number>>({});
  const [checkIns, setCheckIns] = useState<string[]>([]);
  const [bestStreak, setBestStreak] = useState(0);
  const [profile, setProfile] = useState<ProfileData>({});
  const [weightInput, setWeightInput] = useState('');
  const [weightMessage, setWeightMessage] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const [period, setPeriod] = useState<Period>('month');
  const [water, setWater] = useState(0);
  const [showWeightEntry, setShowWeightEntry] = useState(false);
  const weightUnit = profile.measurementSystem === 'imperial' ? 'lb' : 'kg';
  const profileMicroTargets = useMemo(() => micronutrientTargetsFor(profile.age, profile.biologicalSex), [profile.age, profile.biologicalSex]);
  const references = useMemo(() => nutrientDefinitions.map((item) => ({ ...item, reference: profileMicroTargets[item.key] ?? defaultMicronutrientTargets[item.key] })), [profileMicroTargets]);
  const personalTargets = {
    calories: Number(profile.macroGoals?.calories) > 0 ? Number(profile.macroGoals.calories) : targets.calories,
    protein: Number(profile.macroGoals?.protein) > 0 ? Number(profile.macroGoals.protein) : targets.protein,
    carbs: Number(profile.macroGoals?.carbs) > 0 ? Number(profile.macroGoals.carbs) : targets.carbs,
    fat: Number(profile.macroGoals?.fat) > 0 ? Number(profile.macroGoals.fat) : targets.fat,
  };

  useFocusEffect(useCallback(() => {
    let mounted = true;
    async function load() {
      try {
        const path = getNutraFilePath('nutra-data.json');
        const profilePath = getNutraFilePath('nutra-profile.json');
        const saved: SavedData = path && (await FileSystem.getInfoAsync(path)).exists ? JSON.parse(await FileSystem.readAsStringAsync(path)) as SavedData : {};
        const savedProfile: ProfileData = profilePath && (await FileSystem.getInfoAsync(profilePath)).exists ? JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as ProfileData : {};
        const day = dayKey();
        const dayMeals = saved.mealHistory?.[day] || (saved.day === day ? saved.meals : []) || [];
        if (mounted) {
          const history = { ...(saved.mealHistory || {}) };
          if (!history[saved.day || day] && Array.isArray(saved.meals)) history[saved.day || day] = saved.meals;
          setMealHistory(history);
          setCheckIns(Array.isArray(saved.checkIns) ? saved.checkIns : []);
          setBestStreak(Number(saved.bestStreak) || 0);
          setWater(Number(saved.waterHistory?.[day] ?? (saved.day === day ? saved.water : 0)) || 0);
          const weights = savedProfile.weightHistory || {};
          setWeightHistory(weights);
          setProfile(savedProfile);
          setWeightInput(savedProfile.weightKg ? String(Number((savedProfile.weightKg * (savedProfile.measurementSystem === 'imperial' ? 2.2046226218 : 1)).toFixed(1))) : '');
          setSelectedDay(day);
          setMeals(Array.isArray(dayMeals) ? dayMeals : []);
        }
      } catch {
        if (mounted) { setMeals([]); setMealHistory({}); setWeightHistory({}); setCheckIns([]); setBestStreak(0); setWater(0); }
      }
    }
    void load();
    return () => { mounted = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));

  const totals = useMemo(() => meals.reduce((sum, meal) => ({
    calories: sum.calories + (Number(meal.calories) || 0),
    protein: sum.protein + (Number(meal.protein) || 0),
    carbs: sum.carbs + (Number(meal.carbs) || 0),
    fat: sum.fat + (Number(meal.fat) || 0),
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 }), [meals]);

  const nutrientTotals = useMemo(() => references.map((item) => {
    const amounts = meals.flatMap((meal) => {
      const amount = meal.micronutrients?.[item.key];
      return typeof amount === 'number' && Number.isFinite(amount) ? [amount] : [];
    });
    return { ...item, total: amounts.reduce((sum, amount) => sum + amount, 0), sources: amounts.length };
  }), [meals]);

  const averageScore = meals.length ? meals.reduce((sum, meal) => sum + rateFood(meal.name).score, 0) / meals.length : 0;
  const foodNames = meals.map((meal) => normalize(meal.name));
  const hasProduceOrLegumes = foodNames.some((name) => /aguacate|manzana|pera|limon|naranja|fresa|mango|uva|platano|banana|papaya|melon|sandia|pina|durazno|ciruela|brocoli|zanahoria|espinaca|lechuga|tomate|jitomate|pepino|cebolla|coliflor|verdura|fruta|papa|batata|camote|maiz|lenteja|frijol|garbanzo|legumbre/.test(name));
  const recommendations = useMemo(() => {
    if (!meals.length) return ['Registra lo que comiste para ver el balance del día y recibir recomendaciones basadas en tus alimentos.'];
    const tips: string[] = [];
    if (!hasProduceOrLegumes) tips.push('No aparece fruta, verdura ni legumbres en el registro. Añadir alguna opción de estos grupos puede aportar variedad y fibra.');
    if (totals.protein < personalTargets.protein * 0.7) tips.push('La proteína registrada va por debajo de tu referencia de Hoy. Comprueba que hayas anotado todas tus comidas.');
    if (totals.carbs < personalTargets.carbs * 0.65) tips.push('Los carbohidratos anotados están por debajo de tu referencia. Revisa si registraste todas las porciones del día.');
    if (totals.fat > personalTargets.fat * 1.2) tips.push('Las grasas superan la referencia de Hoy; puedes revisar aceites, salsas y porciones anotadas.');
    if (totals.calories < personalTargets.calories * 0.65) tips.push('El total de energía está lejos de la referencia diaria; revisa si el registro está completo antes de sacar conclusiones.');
    const lowMicros = nutrientTotals.filter((item) => item.sources > 0 && item.total / item.reference < 0.6).sort((a, b) => a.total / a.reference - b.total / b.reference).slice(0, 2);
    lowMicros.forEach((item) => tips.push(`El registro muestra poco ${item.name} frente a la referencia orientativa. Puedes variar con ${item.suggestion}.`));
    if (!tips.length) tips.push('El registro se ve variado. Mantén la variedad y completa las porciones para que el análisis sea más útil.');
    return tips;
  }, [hasProduceOrLegumes, meals.length, nutrientTotals, personalTargets.calories, personalTargets.carbs, personalTargets.fat, personalTargets.protein, totals.calories, totals.carbs, totals.fat, totals.protein]);

  const dateLabel = new Date(`${selectedDay}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const chartDays = useMemo(() => {
    const end = period === 'always' ? new Date(`${dayKey()}T12:00:00`) : new Date(`${selectedDay}T12:00:00`);
    const savedDays = [...new Set([...Object.keys(mealHistory), ...Object.keys(weightHistory)])].filter((key) => key <= trendDayKey(end)).sort();
    const start = period === 'always' && savedDays.length ? new Date(`${savedDays[0]}T12:00:00`) : new Date(end);
    const count = period === 'always'
      ? Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
      : (periodDays[period] || 1);
    if (period !== 'always') start.setDate(start.getDate() - count + 1);
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(start); date.setDate(start.getDate() + index);
      const key = trendDayKey(date); const dayMeals = mealHistory[key] || [];
      const totals = dayMeals.reduce((sum, meal) => ({ calories: sum.calories + (Number(meal.calories) || 0), protein: sum.protein + (Number(meal.protein) || 0), carbs: sum.carbs + (Number(meal.carbs) || 0), fat: sum.fat + (Number(meal.fat) || 0) }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
      return { key, date, meals: dayMeals, ...totals, rating: dayMeals.length ? dayMeals.reduce((sum, meal) => sum + rateFood(meal.name).score, 0) / dayMeals.length : 0, ...(Number.isFinite(weightHistory[key]) ? { weightKg: weightHistory[key] * (weightUnit === 'lb' ? 2.2046226218 : 1) } : {}) };
    });
  }, [mealHistory, period, selectedDay, weightHistory, weightUnit]);
  const saveWeight = async () => {
    const entered = Number(weightInput.trim().replace(',', '.'));
    const weightKg = weightUnit === 'lb' ? entered / 2.2046226218 : entered;
    if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300) {
      setWeightMessage(weightUnit === 'lb' ? 'Indica un peso entre 66 y 661 lb.' : 'Indica un peso entre 30 y 300 kg.');
      return;
    }
    setSavingWeight(true);
    setWeightMessage('');
    try {
      const profilePath = getNutraFilePath('nutra-profile.json');
      if (!profilePath) throw new Error('No se pudo acceder al almacenamiento de la cuenta.');
      const savedProfile: ProfileData = (await FileSystem.getInfoAsync(profilePath)).exists ? JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as ProfileData : {};
      const history = { ...(savedProfile.weightHistory || {}), [dayKey()]: weightKg };
      const goals = savedProfile.age !== undefined && savedProfile.biologicalSex && savedProfile.heightCm && savedProfile.activityLevel && savedProfile.intention
        ? calculateDailyMacroGoals({ age: savedProfile.age, biologicalSex: savedProfile.biologicalSex, heightCm: savedProfile.heightCm, weightKg, activityLevel: savedProfile.activityLevel, intention: savedProfile.intention })
        : null;
      const updatedProfile = { ...savedProfile, weightKg, weightHistory: history, ...(goals ? { macroGoals: goals } : {}) };
      await writeNutraFile(profilePath, JSON.stringify(updatedProfile));
      setWeightHistory(history);
      setProfile(updatedProfile);
      setWeightMessage(goals ? 'Peso y objetivos diarios actualizados.' : savedProfile.age !== undefined && savedProfile.age < 18 ? 'Peso guardado. Los objetivos para menores no se recalculan aquí.' : 'Peso guardado. Completa tus datos de perfil para calcular objetivos personalizados.');
      setShowWeightEntry(false);
      setSelectedDay(dayKey());
    } catch (error) {
      setWeightMessage(error instanceof Error ? error.message : 'No se pudo guardar el peso. Inténtalo de nuevo.');
    } finally {
      setSavingWeight(false);
    }
  };
  const selectChartDay = (key: string) => {
    setSelectedDay(key);
    setMeals(mealHistory[key] || []);
  };
  const qualityLabel = averageScore >= 8 ? 'Composición favorable en lo registrado' : averageScore >= 6 ? 'Composición mixta según los alimentos' : 'Revisa frecuencia y porciones anotadas';

  if (!fontsLoaded) return <SafeAreaView style={styles.safeArea} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <NutraRefreshScrollView onRefresh={() => setPullRefreshKey((key) => key + 1)} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Progreso</Text>
        <Text style={styles.subtitle}>Tu evolución, día a día</Text>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
          <View style={{ flex: 1, minWidth: 0, backgroundColor: '#1A1B19', borderRadius: 19, borderWidth: 1, borderColor: '#30312C', padding: 14 }}>
            <Text style={{ color: '#BFC0B8', fontSize: 12, fontWeight: '700' }}>Tu peso</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 7 }}>
              <Text style={{ color: '#F3F4EE', fontSize: 31, fontWeight: '900', letterSpacing: -1.2 }}>{profile.weightKg ? format(profile.weightKg * (weightUnit === 'lb' ? 2.2046226218 : 1)) : '—'}</Text>
              <Text style={{ color: '#A3A69C', fontSize: 13, fontWeight: '700' }}>{weightUnit}</Text>
            </View>
            <View style={{ height: 7, borderRadius: 5, backgroundColor: '#30312C', marginTop: 9, overflow: 'hidden' }}>
              <View style={{ width: profile.weightKg ? '72%' : '0%', height: '100%', backgroundColor: '#79F04B', borderRadius: 5 }} />
            </View>
            <Text style={{ color: '#A3A69C', fontSize: 9, marginTop: 8 }} numberOfLines={2}>{profile.weightKg ? 'Último peso guardado en tu perfil' : 'Aún no has registrado tu peso'}</Text>
            <Pressable accessibilityRole="button" onPress={() => setShowWeightEntry((value) => !value)} style={{ backgroundColor: '#F2F2F0', borderRadius: 12, minHeight: 40, marginTop: 13, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: '#151613', fontSize: 10, fontWeight: '800' }}>Registrar peso</Text>
              <Text style={{ color: '#151613', fontSize: 17 }}>→</Text>
            </Pressable>
          </View>
                  <Pressable onPress={() => router.push('/explore')} accessibilityRole="button" accessibilityLabel="Ver calendario e historial de racha" style={{ flex: 1, minWidth: 0, backgroundColor: '#1A1B19', borderRadius: 19, borderWidth: 1, borderColor: '#41452C', padding: 13, marginBottom: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#292B22', alignItems: 'center', justifyContent: 'center' }}><Image source={require('../../assets/images/streak-flame.png')} style={{ width: 34, height: 34 }} resizeMode="contain" /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#F3F4EE', fontSize: 21, fontWeight: '800' }}>{calculateStreak(checkIns)} {calculateStreak(checkIns) === 1 ? 'día' : 'días'}</Text>
              <Text style={{ color: '#C6C7C0', fontSize: 10, marginTop: 2 }}>de racha actual · récord {bestStreak} días</Text>
              <Text style={{ color: '#E8FF64', fontSize: 9, fontWeight: '700', marginTop: 5 }}>Cada día cuenta · Ver calendario ›</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
            {Array.from({ length: 7 }, (_, index) => {
              const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() - (6 - index));
              const key = trendDayKey(date); const logged = (mealHistory[key] || []).length > 0;
              return <View key={key} style={{ alignItems: 'center', gap: 5 }}>
                <Text style={{ color: '#92948A', fontSize: 8 }}>{['D', 'L', 'M', 'X', 'J', 'V', 'S'][date.getDay()]}</Text>
                <View style={{ width: 25, height: 25, borderRadius: 13, backgroundColor: logged ? '#E8FF64' : '#30312C', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: logged ? '#202119' : '#92948A', fontSize: 11, fontWeight: '800' }}>{date.getDate()}</Text></View>
                <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: logged ? '#E8FF64' : 'transparent' }} />
              </View>;
            })}
          </View>
        </Pressable>
        </View>

        {showWeightEntry && <View style={styles.weightEntryCard}>
          <Text style={styles.sectionTitle}>Registrar peso</Text>
          <Text style={styles.sectionCaption}>Se guardará en tu historial y actualizará tus objetivos si tienes el perfil completo.</Text>
          <View style={styles.weightEntryRow}><TextInput accessibilityLabel={`Peso actual en ${weightUnit}`} value={weightInput} onChangeText={setWeightInput} keyboardType="decimal-pad" placeholder={weightUnit === 'lb' ? '150' : '68'} placeholderTextColor="#777970" style={styles.weightInput} /><Text style={styles.weightUnit}>{weightUnit}</Text><Pressable accessibilityRole="button" disabled={savingWeight} onPress={() => void saveWeight()} style={[styles.weightSaveButton, savingWeight && styles.weightSaveButtonDisabled]}><Text style={styles.weightSaveText}>{savingWeight ? 'Guardando…' : 'Guardar'}</Text></Pressable></View>
          {!!weightMessage && <Text style={styles.weightMessage}>{weightMessage}</Text>}
        </View>}

        <View style={{ backgroundColor: '#1A1B19', borderRadius: 19, borderWidth: 1, borderColor: '#30312C', padding: 15, marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={styles.sectionTitle}>Tendencia de peso</Text>
            <Text style={{ color: '#8AF04C', borderColor: '#31542B', borderWidth: 1, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, fontSize: 9, fontWeight: '800' }}>{chartDays.some((day) => typeof day.weightKg === 'number') ? 'Historial registrado' : 'Sin datos aún'}</Text>
          </View>
          <TrendChart title="" caption="" days={chartDays} selectedKey={selectedDay} onSelect={selectChartDay} series={[{ key: 'weightKg', label: weightUnit, color: '#8AF04C' }]} minValue={chartDays.some((day) => typeof day.weightKg === 'number') ? Math.max(0, Math.min(...chartDays.flatMap((day) => typeof day.weightKg === 'number' ? [day.weightKg] : [])) - 2) : 0} maxValue={chartDays.some((day) => typeof day.weightKg === 'number') ? Math.max(...chartDays.flatMap((day) => typeof day.weightKg === 'number' ? [day.weightKg] : [])) + 2 : 100} period={period} axisUnit={weightUnit} />
          <View style={{ flexDirection: 'row', backgroundColor: '#242522', borderRadius: 24, padding: 4, marginTop: 8 }}>
            {([{ value: 'month', label: '30D' }, { value: 'sixMonth', label: '6M' }, { value: 'year', label: '1A' }, { value: 'always', label: 'All' }] as const).map((option) => <Pressable key={option.value} onPress={() => setPeriod(option.value)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 20, backgroundColor: period === option.value ? '#F1F1EF' : 'transparent' }}><Text style={{ color: period === option.value ? '#171815' : '#A3A69C', fontSize: 10, fontWeight: '800' }}>{option.label}</Text></Pressable>)}
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', borderRadius: 18, padding: 14, marginBottom: 12 }}>
          <Text style={{ color: '#8AF04C', fontSize: 24, fontWeight: '900' }}>↗</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#F3F4EE', fontSize: 12, fontWeight: '800' }}>{chartDays.filter((day) => typeof day.weightKg === 'number').length > 1 ? 'Tu tendencia de peso está registrada' : 'Construye tu historial de peso'}</Text>
            <Text style={{ color: '#A3A69C', fontSize: 10, marginTop: 4 }}>{chartDays.filter((day) => typeof day.weightKg === 'number').length > 1 ? 'Sigue registrando tu peso para comparar periodos.' : 'Registra tu peso de forma periódica para ver cambios reales.'}</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
          <View style={{ flex: 1, minWidth: 0, backgroundColor: '#1A1B19', borderRadius: 18, borderWidth: 1, borderColor: '#30312C', padding: 14 }}>
            <Text style={{ color: '#A3A69C', fontSize: 10, fontWeight: '700' }}>Calorías diarias</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
              <Text style={{ color: '#F3F4EE', fontSize: 22, fontWeight: '900' }}>{format(totals.calories)}</Text>
              <Text style={{ color: '#A3A69C', fontSize: 10 }}>/ {format(personalTargets.calories)} kcal</Text>
            </View>
            <View style={{ height: 7, borderRadius: 5, backgroundColor: '#30312C', marginTop: 10, overflow: 'hidden' }}><View style={{ width: `${Math.min(100, totals.calories / personalTargets.calories * 100)}%`, height: '100%', backgroundColor: '#79F04B', borderRadius: 5 }} /></View>
          </View>
          <View style={{ flex: 1, minWidth: 0, backgroundColor: '#1A1B19', borderRadius: 18, borderWidth: 1, borderColor: '#30312C', padding: 14 }}>
            <Text style={{ color: '#A3A69C', fontSize: 10, fontWeight: '700' }}>Agua</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
              <Text style={{ color: '#F3F4EE', fontSize: 22, fontWeight: '900' }}>{format(water)}</Text>
              <Text style={{ color: '#A3A69C', fontSize: 10 }}>/ 2,5 L</Text>
            </View>
            <View style={{ height: 7, borderRadius: 5, backgroundColor: '#30312C', marginTop: 10, overflow: 'hidden' }}><View style={{ width: `${Math.min(100, water / 2.5 * 100)}%`, height: '100%', backgroundColor: '#16C8E8', borderRadius: 5 }} /></View>
          </View>
        </View>

        <Text style={{ color: '#F3F4EE', fontSize: 16, fontWeight: '800', marginTop: 8, marginBottom: 10 }}>Análisis detallado</Text>
        <TrendChart title="Calorías por día" caption="Energía registrada cada día · desliza para recorrer el periodo" days={chartDays} selectedKey={selectedDay} onSelect={selectChartDay} series={[{ key: 'calories', label: 'kcal', color: '#E8FF64' }]} maxValue={Math.max(personalTargets.calories, ...chartDays.map((day) => day.calories))} period={period} axisUnit="kcal" />
        <TrendChart title="Macros por día" caption="Proteínas, carbohidratos y grasas en gramos" days={chartDays} selectedKey={selectedDay} onSelect={selectChartDay} series={[{ key: 'protein', label: 'Proteína', color: '#8FC9A0' }, { key: 'carbs', label: 'Carbos', color: '#E8FF64' }, { key: 'fat', label: 'Grasas', color: '#C6B5FF' }]} maxValue={Math.max(personalTargets.carbs, ...chartDays.map((day) => Math.max(day.protein, day.carbs, day.fat)))} period={period} axisUnit="g" />
        <TrendChart title="Valoración de la comida" caption="Promedio diario de valoración orientativa de los alimentos, sobre 10" days={chartDays} selectedKey={selectedDay} onSelect={selectChartDay} series={[{ key: 'rating', label: 'Valoración /10', color: '#E8FF64' }]} maxValue={10} period={period} axisUnit="/10" />

        <View style={styles.recommendationCard}>
          <Text style={styles.sectionKicker}>SIGUIENTES PASOS</Text>
          <Text style={styles.sectionTitle}>Recomendaciones para hoy</Text>
          {recommendations.map((tip, index) => <View key={`${index}-${tip}`} style={styles.tipRow}><Text style={styles.tipNumber}>{String(index + 1).padStart(2, '0')}</Text><Text style={styles.tipText}>{tip}</Text></View>)}
          <Text style={styles.analysisDisclaimer}>Son sugerencias automáticas basadas en el registro y en referencias generales; no sustituyen recomendaciones personales.</Text>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.foodSectionHead}><View><Text style={styles.sectionTitle}>Todo lo que comiste</Text><Text style={styles.sectionCaption}>Incluye porciones y aporte estimado</Text></View><Text style={styles.foodCount}>{meals.length}</Text></View>
          {meals.length === 0 ? <Text style={styles.emptyNote}>Cuando registres comida en Hoy, aquí aparecerá el análisis alimento por alimento.</Text> : meals.map((meal, index) => {
            const rating = rateFood(meal.name);
            return (
              <View key={meal.id || `${meal.name}-${index}`} style={styles.foodRow}>
                <View style={styles.foodRowTop}><View style={styles.foodRowCopy}><Text style={styles.foodName}>{meal.name}</Text><Text style={styles.foodMeta}>{meal.category || 'Comida'} · {format(meal.grams || 0)} g</Text></View><View style={styles.foodScore}><Text style={styles.foodScoreValue}>{rating.score}/10</Text></View></View>
                <Text style={styles.foodMacros}>{format(meal.calories)} kcal  ·  P {format(meal.protein)} g  ·  C {format(meal.carbs)} g  ·  G {format(meal.fat)} g</Text>
                <Text style={styles.foodReason}>{rating.note}</Text>
              </View>
            );
          })}
        </View>
        <Text style={styles.footnote}>Los valores dependen de la información disponible para cada alimento. Las etiquetas de alimentos pueden omitir vitaminas, minerales, fibra o sodio.</Text>
      </NutraRefreshScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#10110F' },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 14, paddingTop: 16, paddingBottom: Platform.OS === 'web' ? 148 : 40 },
  eyebrow: { color: '#9B9D94', fontSize: 9, letterSpacing: 1.7, fontWeight: '800' },
  title: { color: '#F3F4EE', fontSize: 27, fontWeight: '800', letterSpacing: -0.7, marginTop: 2 },
  subtitle: { color: '#92948A', fontSize: 10, marginTop: 5, marginBottom: 14, textTransform: 'capitalize' },
  scoreCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', borderRadius: 20, marginBottom: 13 },
  scoreBubble: { width: 61, height: 61, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22', borderWidth: 1, borderColor: '#5B6135' },
  scoreNumber: { color: '#E8FF64', fontSize: 21, lineHeight: 23, fontWeight: '900' },
  scoreOutOf: { color: '#92948A', fontSize: 8, marginTop: 1 },
  scoreCopy: { flex: 1 },
  sectionKicker: { color: '#E8FF64', fontSize: 8, letterSpacing: 1.3, fontWeight: '800' },
  scoreTitle: { color: '#F3F4EE', fontSize: 13, fontWeight: '700', marginTop: 5 },
  scoreCaption: { color: '#92948A', fontSize: 9, marginTop: 4 },
  periodPicker: { flexDirection: 'row', gap: 4, marginBottom: 11 },
  periodButton: { flex: 1, alignItems: 'center', paddingHorizontal: 3, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: '#30312C', backgroundColor: '#1A1B19' },
  periodButtonActive: { borderColor: '#E8FF64', backgroundColor: '#292B22' },
  periodText: { color: '#92948A', fontSize: 8, fontWeight: '700' },
  periodTextActive: { color: '#E8FF64' },
  weightEntryCard: { backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', borderRadius: 19, padding: 15, marginBottom: 10 },
  weightEntryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  weightInput: { flex: 1, minWidth: 0, color: '#F3F4EE', backgroundColor: '#10110F', borderWidth: 1, borderColor: '#3B3D35', borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 14, fontWeight: '700' },
  weightUnit: { color: '#92948A', fontSize: 11, fontWeight: '700' },
  weightSaveButton: { backgroundColor: '#E8FF64', borderRadius: 12, paddingHorizontal: 15, paddingVertical: 12 },
  weightSaveButtonDisabled: { opacity: 0.6 },
  weightSaveText: { color: '#202119', fontSize: 10, fontWeight: '900' },
  weightMessage: { color: '#E8FF64', fontSize: 9, lineHeight: 14, marginTop: 9 },
  weightNote: { color: '#85877F', fontSize: 8, lineHeight: 13, marginTop: 9 },
  dayPicker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11, paddingHorizontal: 4 },
  dayArrow: { width: 34, height: 34, borderRadius: 12, borderWidth: 1, borderColor: '#30312C', backgroundColor: '#1A1B19', alignItems: 'center', justifyContent: 'center' },
  dayArrowDisabled: { opacity: 0.35 },
  dayArrowText: { color: '#E8FF64', fontSize: 20, lineHeight: 24 },
  dayPickerLabel: { color: '#DADBD4', fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { color: '#BFC0B8', fontSize: 8 },
  trendScroll: { paddingBottom: 2 },
  trendLineSegment: { position: 'absolute', height: 2, borderRadius: 2 },
  trendPoint: { position: 'absolute', width: 8, height: 8, borderRadius: 5, borderWidth: 2, backgroundColor: '#10110F' },
  trendTapTarget: { position: 'absolute', top: 0, alignItems: 'center', justifyContent: 'flex-end', zIndex: 2 },
  gridLine: { position: 'absolute', right: 0, height: 1, backgroundColor: '#30312C' },
  axisUnit: { position: 'absolute', left: 0, top: -1, width: 42, color: '#92948A', fontSize: 8, textAlign: 'right' },
  axisTick: { position: 'absolute', left: -47, top: -5, width: 42, color: '#92948A', fontSize: 8, textAlign: 'right', backgroundColor: '#1A1B19' },
  tickLabel: { color: '#777970', fontSize: 7, height: 14, textAlign: 'center' },
  tickLabelActive: { color: '#E8FF64', fontWeight: '800' },
  trendSelected: { color: '#92948A', fontSize: 8, marginTop: 7 },
  trendAverages: { marginTop: 9, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#30312C', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  trendAverageLabel: { color: '#E8FF64', fontSize: 7, fontWeight: '900', letterSpacing: 0.8 },
  trendAverageValue: { color: '#DADBD4', fontSize: 8, fontWeight: '700' },
  sectionCard: { backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', borderRadius: 19, padding: 15, marginBottom: 12 },
  sectionTitle: { color: '#F3F4EE', fontSize: 14, fontWeight: '800' },
  sectionCaption: { color: '#92948A', fontSize: 9, marginTop: 4, marginBottom: 9 },
  columnChart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingTop: 9, paddingBottom: 3, minHeight: 143 },
  columnChartItem: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'flex-end' },
  columnChartValue: { color: '#F3F4EE', fontSize: 8, fontWeight: '800', height: 13, textAlign: 'center', width: '100%' },
  columnChartStage: { height: 89, width: '100%', alignItems: 'center', justifyContent: 'flex-end', paddingVertical: 2 },
  columnChartTrack: { width: 25, height: '100%', justifyContent: 'flex-end', backgroundColor: '#292A26', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#373832' },
  columnChartFill: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6, minHeight: 2 },
  columnChartLabel: { color: '#DADBD4', fontSize: 8, fontWeight: '700', marginTop: 5, textAlign: 'center' },
  columnChartTarget: { color: '#85877F', fontSize: 6, marginTop: 2, textAlign: 'center', width: '100%' },
  overText: { color: '#F05B5B' },
  nutrientChartGroup: { marginTop: 8 },
  nutrientChartGroupTitle: { color: '#92948A', fontSize: 7, letterSpacing: 1.1, fontWeight: '800', marginBottom: 6 },
  nutrientChartColumns: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  nutrientChartItem: { flex: 1, minWidth: 0, alignItems: 'center' },
  nutrientChartPercent: { color: '#DADBD4', fontSize: 8, fontWeight: '800', height: 12, textAlign: 'center' },
  nutrientChartStage: { height: 60, width: '100%', alignItems: 'center', justifyContent: 'flex-end', paddingVertical: 2 },
  nutrientChartTrack: { width: 18, height: '100%', justifyContent: 'flex-end', backgroundColor: '#292A26', borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: '#373832' },
  nutrientChartFill: { width: '100%', backgroundColor: '#C6B5FF', borderTopLeftRadius: 5, borderTopRightRadius: 5, minHeight: 2 },
  nutrientChartName: { color: '#DADBD4', fontSize: 7, fontWeight: '700', marginTop: 4 },
  nutrientChartAmount: { color: '#85877F', fontSize: 6, marginTop: 2, textAlign: 'center' },
  recommendationCard: { backgroundColor: '#202119', borderWidth: 1, borderColor: '#4C502F', borderRadius: 19, padding: 16, marginBottom: 12 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 13 },
  tipNumber: { color: '#E8FF64', fontSize: 9, fontWeight: '900', paddingTop: 2 },
  tipText: { flex: 1, color: '#D5D6CE', fontSize: 10, lineHeight: 16 },
  analysisDisclaimer: { color: '#85877F', fontSize: 8, lineHeight: 13, marginTop: 14 },
  foodSectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  foodCount: { color: '#202119', backgroundColor: '#E8FF64', minWidth: 25, height: 25, textAlign: 'center', textAlignVertical: 'center', borderRadius: 13, overflow: 'hidden', fontSize: 9, fontWeight: '900', paddingTop: 6 },
  foodRow: { borderTopWidth: 1, borderTopColor: '#30312C', paddingVertical: 12 },
  foodRowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  foodRowCopy: { flex: 1 },
  foodName: { color: '#F3F4EE', fontSize: 11, fontWeight: '700' },
  foodMeta: { color: '#92948A', fontSize: 8, marginTop: 3 },
  foodScore: { backgroundColor: '#292B22', borderRadius: 9, paddingVertical: 5, paddingHorizontal: 7 },
  foodScoreValue: { color: '#E8FF64', fontSize: 8, fontWeight: '800' },
  foodMacros: { color: '#C6C7C0', fontSize: 8, marginTop: 7 },
  foodReason: { color: '#92948A', fontSize: 8, lineHeight: 12, marginTop: 4 },
  emptyNote: { color: '#92948A', fontSize: 10, lineHeight: 15, marginTop: 7 },
  footnote: { color: '#777970', fontSize: 8, lineHeight: 13, marginHorizontal: 3, marginBottom: 16 },
});
