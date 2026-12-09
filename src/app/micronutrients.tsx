import { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from '../components/nutra-file-system';
import { useFocusEffect } from 'expo-router';
import { NutraRefreshScrollView } from '../components/NutraRefreshScrollView';
import { getNutraFilePath } from '../components/auth-session';
import { defaultMicronutrientTargets, micronutrientTargetsFor, type NutritionSex } from '../data/nutritionGoals';

type NutrientKey = keyof typeof defaultMicronutrientTargets;
type NutrientMeal = { name?: string; grams: number; calories?: number; protein?: number; carbs?: number; fat?: number; micronutrients?: Partial<Record<NutrientKey, number | null>> };
type SavedNutraData = { day?: string; meals?: NutrientMeal[]; selectedDate?: string; mealHistory?: Record<string, NutrientMeal[]> };

const todayKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const nutrientGroups = [
  {
    title: 'Vitaminas',
    caption: 'Referencias diarias de vitaminas',
    color: '#E8FF64',
    items: [
      { key: 'vitaminA', name: 'Vitamina A', unit: 'µg' },
      { key: 'vitaminB1', name: 'Vitamina B1', unit: 'mg' },
      { key: 'vitaminB2', name: 'Vitamina B2', unit: 'mg' },
      { key: 'vitaminB3', name: 'Vitamina B3', unit: 'mg' },
      { key: 'vitaminB5', name: 'Vitamina B5', unit: 'mg' },
      { key: 'vitaminB6', name: 'Vitamina B6', unit: 'mg' },
      { key: 'vitaminB9', name: 'Vitamina B9 (folato)', unit: 'µg' },
      { key: 'vitaminB12', name: 'Vitamina B12', unit: 'µg' },
      { key: 'vitaminC', name: 'Vitamina C', unit: 'mg' },
      { key: 'vitaminD', name: 'Vitamina D', unit: 'µg' },
      { key: 'vitaminE', name: 'Vitamina E', unit: 'mg' },
      { key: 'vitaminK', name: 'Vitamina K', unit: 'µg' },
      { key: 'biotin', name: 'Biotina (B7)', unit: 'µg' },
    ],
  },
  {
    title: 'Minerales',
    caption: 'Referencias diarias de minerales',
    color: '#E8FF64',
    items: [
      { key: 'calcium', name: 'Calcio', unit: 'mg' },
      { key: 'chloride', name: 'Cloro', unit: 'mg' },
      { key: 'chromium', name: 'Cromo', unit: 'µg' },
      { key: 'copper', name: 'Cobre', unit: 'mg' },
      { key: 'fluoride', name: 'Flúor', unit: 'mg' },
      { key: 'phosphorus', name: 'Fósforo', unit: 'mg' },
      { key: 'iron', name: 'Hierro', unit: 'mg' },
      { key: 'iodine', name: 'Yodo', unit: 'µg' },
      { key: 'magnesium', name: 'Magnesio', unit: 'mg' },
      { key: 'manganese', name: 'Manganeso', unit: 'mg' },
      { key: 'molybdenum', name: 'Molibdeno', unit: 'µg' },
      { key: 'potassium', name: 'Potasio', unit: 'mg' },
      { key: 'selenium', name: 'Selenio', unit: 'µg' },
      { key: 'sodium', name: 'Sodio', unit: 'mg' },
      { key: 'zinc', name: 'Zinc', unit: 'mg' },
    ],
  },
  {
    title: 'Otros nutrientes',
    caption: 'Fibra, azúcar, sal y grasas saturadas',
    color: '#E8FF64',
    items: [
      { key: 'fiber', name: 'Fibra', unit: 'g' },
      { key: 'sugar', name: 'Azúcares', unit: 'g' },
      { key: 'salt', name: 'Sal', unit: 'g' },
      { key: 'saturatedFat', name: 'Grasas saturadas', unit: 'g' },
    ],
  },
] as const;

function formatAmount(value: number) {
  return value.toLocaleString('es-ES', { maximumFractionDigits: 1 });
}

function mealNutrientValue(meal: NutrientMeal, key: NutrientKey): number | null {
  const saved = meal.micronutrients?.[key];
  if (typeof saved === 'number' && Number.isFinite(saved)) return saved;
  if (!['phosphorus', 'sugar', 'fiber', 'salt', 'saturatedFat'].includes(key)) return null;
  const name = (meal.name || '').toLocaleLowerCase('es').normalize('NFD').replace(/[\\u0300-\\u036f]/g, ' ');
  const factor = Math.max(0, meal.grams || 0) / 100;
  const fat = Math.max(0, meal.fat || 0) / (factor || 1);
  let estimate: Record<string, number>;
  if (/pollo|pavo|ternera|vacuno|res|cerdo|cordero|carne|jamon|chorizo|salchicha|bacon|salami/.test(name)) estimate = { phosphorus: 200, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.32 };
  else if (/salmon|atun|pescado|merluza|bacalao|sardina|trucha|marisco|gamba|camaron/.test(name)) estimate = { phosphorus: 210, sugar: 0, fiber: 0, salt: 0.15, saturatedFat: fat * 0.22 };
  else if (/huevo|leche|queso|yogur|yogurt|crema/.test(name)) estimate = { phosphorus: 150, sugar: /leche|yogur|yogurt/.test(name) ? 4.5 : 1, fiber: 0, salt: 0.12, saturatedFat: fat * 0.62 };
  else if (/lenteja|garbanzo|frijol|alubia|soja|soya|tofu|legumbre/.test(name)) estimate = { phosphorus: 150, sugar: 1, fiber: 7, salt: 0.02, saturatedFat: fat * 0.08 };
  else if (/manzana|pera|platano|banana|naranja|mandarina|limon|uva|fresa|mango|pina|papaya|fruta/.test(name)) estimate = { phosphorus: 20, sugar: 10, fiber: 2, salt: 0, saturatedFat: fat * 0.08 };
  else if (/brocoli|coliflor|espinaca|lechuga|tomate|pimiento|pepino|calabacin|zanahoria|cebolla|verdura/.test(name)) estimate = { phosphorus: 40, sugar: 3, fiber: 2.5, salt: 0.05, saturatedFat: fat * 0.08 };
  else if (/arroz|avena|pasta|pan|tortilla|quinoa|cereal|harina/.test(name)) estimate = { phosphorus: 110, sugar: 1, fiber: /integral|avena|quinoa/.test(name) ? 4 : 2, salt: 0.3, saturatedFat: fat * 0.15 };
  else estimate = { phosphorus: 80, sugar: 2, fiber: 1, salt: 0.1, saturatedFat: fat * 0.2 };
  return (estimate[key] ?? 0) * factor;
}

function excessTone(ratio: number) {
  if (ratio < 1.05) return undefined;
  if (ratio < 1.2) return '#D64545';
  if (ratio < 1.5) return '#C62828';
  if (ratio < 2) return '#B71C1C';
  return '#7F1D1D';
}

function NutrientRow({
  nutrientKey,
  name,
  unit,
  reference,
  color,
  meals,
}: {
  nutrientKey: NutrientKey;
  name: string;
  unit: string;
  reference: number;
  color: string;
  meals: NutrientMeal[];
}) {
  const availableMeals = meals.filter((meal) => mealNutrientValue(meal, nutrientKey) !== null);
  const total = availableMeals.reduce((sum, meal) => sum + (mealNutrientValue(meal, nutrientKey) || 0), 0);
  const hasData = availableMeals.length > 0;
  const progress = hasData ? Math.min(total / reference, 1) : 0;
  const over = hasData ? excessTone(total / reference) : undefined;

  return (
    <View style={styles.nutrientRow}>
      <View style={styles.nutrientHeader}>
        <View style={styles.nameGroup}>
          <View style={[styles.nutrientDot, { backgroundColor: over || color }]} />
          <Text style={[styles.nutrientName, over ? { color: over } : null]}>{name}</Text>
        </View>
        <Text style={[styles.nutrientValue, over ? { color: over } : null]}>
          {hasData ? `${formatAmount(total)} ${unit}` : 'Sin dato'}
        </Text>
      </View>
      <View style={styles.segmentTrack}>
        {Array.from({ length: 12 }, (_, index) => (
          <View
            key={index}
            style={[styles.segment, index < Math.round(progress * 12) && hasData ? { backgroundColor: over || color } : null]}
          />
        ))}
      </View>
      <View style={styles.nutrientFooter}>
        <Text style={styles.sourceCount}>{hasData ? `En ${availableMeals.length} alimento${availableMeals.length === 1 ? '' : 's'}` : 'No informado por el producto'}</Text>
        <Text style={styles.reference}>Referencia diaria {reference} {unit}</Text>
      </View>
    </View>
  );
}

export default function MicronutrientsScreen() {
  const [meals, setMeals] = useState<NutrientMeal[]>([]);
  const [targets, setTargets] = useState(defaultMicronutrientTargets);
  const [profileAge, setProfileAge] = useState<number | null>(null);
  const [profileSex, setProfileSex] = useState<NutritionSex>('unspecified');
  const fontsLoaded = useNutraFonts();
  const [pullRefreshKey, setPullRefreshKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let mounted = true;
    async function loadToday() {
      try {
        const profilePath = getNutraFilePath('nutra-profile.json');
        if (profilePath && (await FileSystem.getInfoAsync(profilePath)).exists) {
          const profile = JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as { age?: number; biologicalSex?: NutritionSex };
          const age = Number(profile.age);
          const sex = profile.biologicalSex || 'unspecified';
          if (mounted) { setProfileAge(Number.isFinite(age) && age > 0 ? age : null); setProfileSex(sex); setTargets(micronutrientTargetsFor(age, sex)); }
        } else if (mounted) { setProfileAge(null); setProfileSex('unspecified'); setTargets(defaultMicronutrientTargets); }
        const path = getNutraFilePath('nutra-data.json');
        if (!path || !(await FileSystem.getInfoAsync(path)).exists) { if (mounted) setMeals([]); return; }
        const saved = JSON.parse(await FileSystem.readAsStringAsync(path)) as SavedNutraData;
        const selectedDay = saved.selectedDate || todayKey();
        const selectedMeals = saved.mealHistory?.[selectedDay] || (saved.day === selectedDay ? saved.meals : []);
        if (mounted) setMeals(Array.isArray(selectedMeals) ? selectedMeals : []);
      } catch {
        if (mounted) setMeals([]);
      }
    }
    void loadToday();
    return () => { mounted = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));

  const coveredFoods = meals.filter((meal) => Object.values(meal.micronutrients || {}).some((value) => Number.isFinite(value))).length;

  if (!fontsLoaded) return <SafeAreaView style={styles.safeArea} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <NutraRefreshScrollView onRefresh={() => setPullRefreshKey((key) => key + 1)} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.eyebrow}>NUTRA  /  DETALLE NUTRICIONAL</Text>
        <Text style={styles.title}>Nutrientes</Text>
        <Text style={styles.subtitle}>Vitaminas, minerales y otros nutrientes de hoy.</Text>

        <View style={styles.summaryCard}>
          <View style={styles.summaryIcon}><Text style={styles.summaryIconText}>✳</Text></View>
          <View style={styles.summaryCopy}>
            <Text style={styles.summaryKicker}>DATOS DISPONIBLES</Text>
            <Text style={styles.summaryText}>{meals.length ? `${coveredFoods} de ${meals.length} alimentos incluyen micronutrientes.` : 'Añade comida en Hoy para ver sus nutrientes.'}</Text>
          </View>
          <Text style={styles.summaryChevron}>↗</Text>
        </View>

        {nutrientGroups.map((group) => (
          <View key={group.title} style={styles.group}>
            <View style={styles.groupHeading}>
              <View>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <Text style={styles.groupCaption}>{group.caption}</Text>
              </View>
              <View style={[styles.groupBadge, { borderColor: `${group.color}55`, backgroundColor: `${group.color}16` }]}>
                <Text style={[styles.groupBadgeText, { color: group.color }]}>{group.items.length}</Text>
              </View>
            </View>
            <View style={styles.groupCard}>
              {group.items.map((item, index) => (
                <View key={item.key} style={index < group.items.length - 1 ? styles.rowDivider : undefined}>
                  <NutrientRow
                    nutrientKey={item.key}
                    name={item.name}
                    unit={item.unit}
                    reference={targets[item.key as keyof typeof targets] ?? item.reference}
                    color={group.color}
                    meals={meals}
                  />
                </View>
              ))}
            </View>
          </View>
        ))}

        <Text style={styles.disclaimer}>
          {profileAge ? `Referencias ajustadas a tu perfil (${profileAge} años, ${profileSex === 'female' ? 'mujer' : profileSex === 'male' ? 'hombre' : 'sexo no indicado'}). Para edades fuera de los rangos de referencia se muestran valores generales. ` : 'Añade tu edad y sexo biológico en Perfil para personalizar las referencias. '}Los productos pueden no declarar todos sus nutrientes; un dato ausente no significa que el alimento contenga cero.
        </Text>
      </NutraRefreshScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#10110F' },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 20, paddingBottom: Platform.OS === 'web' ? 148 : 38 },
  eyebrow: { color: '#9B9D94', fontSize: 9, letterSpacing: 1.7, fontWeight: '800' },
  title: { color: '#F3F4EE', fontSize: 27, fontWeight: '800', letterSpacing: -0.8, marginTop: 9 },
  subtitle: { color: '#9B9D94', fontSize: 11, marginTop: 6, marginBottom: 20 },
  summaryCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', borderRadius: 20, padding: 15, marginBottom: 26 },
  summaryIcon: { width: 39, height: 39, borderRadius: 14, backgroundColor: '#292B22', alignItems: 'center', justifyContent: 'center' },
  summaryIconText: { color: '#E8FF64', fontSize: 19, fontWeight: '800' },
  summaryCopy: { flex: 1 },
  summaryKicker: { color: '#E8FF64', fontSize: 8, letterSpacing: 1.1, fontWeight: '800' },
  summaryText: { color: '#F3F4EE', fontSize: 10, marginTop: 4 },
  summaryChevron: { color: '#E8FF64', fontSize: 17, fontWeight: '700' },
  group: { marginBottom: 23 },
  groupHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11 },
  groupTitle: { color: '#F3F4EE', fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  groupCaption: { color: '#92948A', fontSize: 9, marginTop: 4 },
  groupBadge: { width: 29, height: 29, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  groupBadgeText: { fontSize: 10, fontWeight: '800' },
  groupCard: { backgroundColor: '#1A1B19', borderRadius: 19, borderWidth: 1, borderColor: '#30312C', paddingHorizontal: 14 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: '#30312C' },
  nutrientRow: { paddingVertical: 13 },
  nutrientHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  nameGroup: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  nutrientDot: { width: 7, height: 7, borderRadius: 4 },
  nutrientName: { color: '#E7E8E2', fontSize: 11, fontWeight: '700' },
  nutrientValue: { color: '#F3F4EE', fontSize: 10, fontWeight: '800' },
  segmentTrack: { flexDirection: 'row', gap: 4, height: 6 },
  segment: { flex: 1, backgroundColor: '#30312C', borderRadius: 4 },
  nutrientFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 7 },
  sourceCount: { color: '#92948A', fontSize: 8 },
  reference: { color: '#92948A', fontSize: 8 },
  disclaimer: { color: '#92948A', fontSize: 9, lineHeight: 14, marginTop: 2, marginBottom: 12 },
});
