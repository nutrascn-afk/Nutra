import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from '../components/nutra-file-system';
import { useFocusEffect, useRouter } from 'expo-router';
import { getNutraFilePath } from '../components/auth-session';
import { NutraRefreshScrollView } from '../components/NutraRefreshScrollView';

type CalendarMode = 'week' | 'month' | 'year';
type MealLog = { id?: string };
type NutraSavedData = {
  checkIns?: string[];
  bestStreak?: number;
  day?: string;
  meals?: MealLog[];
  mealHistory?: Record<string, MealLog[]>;
  lastMealIgnitionDay?: string;
};

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const monthCells = (year: number, month: number) => {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: 42 }, (_, index) => {
    const number = index - offset + 1;
    return number < 1 || number > days ? null : new Date(year, month, number, 12);
  });
};

function streakLength(days: string[]) {
  const recorded = new Set(days);
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  let total = 0;
  while (recorded.has(dayKey(date))) {
    total += 1;
    date.setDate(date.getDate() - 1);
  }
  return total;
}

export default function TabTwoScreen() {
  const router = useRouter();
  const fontsLoaded = useNutraFonts();
  const [pullRefreshKey, setPullRefreshKey] = useState(0);
  const [checkIns, setCheckIns] = useState<string[]>([]);
  const [bestStreak, setBestStreak] = useState(0);
  const [mealHistory, setMealHistory] = useState<Record<string, MealLog[]>>({});
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('month');
  const [calendarCursor, setCalendarCursor] = useState(() => new Date());
  const [flameIgnition] = useState(() => new Animated.Value(1));
  const [flameFlicker] = useState(() => new Animated.Value(0));
  const lastAnimatedDay = useRef<string | undefined>(undefined);

  useEffect(() => {
    const flicker = Animated.loop(Animated.sequence([
      Animated.timing(flameFlicker, { toValue: 1, duration: 430, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(flameFlicker, { toValue: 0.28, duration: 310, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(flameFlicker, { toValue: 0.78, duration: 270, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(flameFlicker, { toValue: 0, duration: 470, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    flicker.start();
    return () => flicker.stop();
  }, [flameFlicker]);

  useFocusEffect(useCallback(() => {
    let mounted = true;
    async function loadProgress() {
      try {
        const path = getNutraFilePath('nutra-data.json');
        if (!path || !(await FileSystem.getInfoAsync(path)).exists) return;
        const saved = JSON.parse(await FileSystem.readAsStringAsync(path)) as NutraSavedData;
        if (!mounted) return;
        if (saved.lastMealIgnitionDay && saved.lastMealIgnitionDay !== lastAnimatedDay.current) {
          lastAnimatedDay.current = saved.lastMealIgnitionDay;
          flameIgnition.stopAnimation();
          flameIgnition.setValue(0);
          Animated.sequence([
            Animated.timing(flameIgnition, { toValue: 0.24, duration: 220, useNativeDriver: true }),
            Animated.spring(flameIgnition, { toValue: 1, friction: 5, tension: 145, useNativeDriver: true }),
          ]).start();
        }
        setCheckIns(Array.isArray(saved.checkIns) ? saved.checkIns : []);
        setBestStreak(Number(saved.bestStreak) || 0);
        const history = { ...(saved.mealHistory || {}) };
        if (saved.day && Array.isArray(saved.meals) && !history[saved.day]) history[saved.day] = saved.meals;
        setMealHistory(history);
      } catch {
        if (mounted) {
          setCheckIns([]);
          setMealHistory({});
        }
      }
    }
    void loadProgress();
    return () => { mounted = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flameIgnition, pullRefreshKey]));

  const week = useMemo(() => {
    const monday = new Date(calendarCursor);
    monday.setDate(calendarCursor.getDate() - ((calendarCursor.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      return { date, key: dayKey(date) };
    });
  }, [calendarCursor]);
  const month = useMemo(() => monthCells(calendarCursor.getFullYear(), calendarCursor.getMonth()), [calendarCursor]);
  const year = calendarCursor.getFullYear();
  const yearMonths = Array.from({ length: 12 }, (_, index) => index);
  const loggedDays = useMemo(() => new Set(Object.entries(mealHistory).filter(([, meals]) => meals.length > 0).map(([key]) => key)), [mealHistory]);
  const latestLoggedDay = [...loggedDays].sort().pop();
  const streak = streakLength(checkIns);
  const calendarTitle = calendarMode === 'year'
    ? String(year)
    : calendarMode === 'month'
      ? calendarCursor.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' })
      : `${week[0].date.getDate()} – ${week[6].date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}`;

  function moveCalendar(direction: -1 | 1) {
    const next = new Date(calendarCursor);
    if (calendarMode === 'week') next.setDate(next.getDate() + 7 * direction);
    if (calendarMode === 'month') next.setMonth(next.getMonth() + direction, 1);
    if (calendarMode === 'year') next.setFullYear(next.getFullYear() + direction, 0, 1);
    setCalendarCursor(next);
  }

  if (!fontsLoaded) return <SafeAreaView style={styles.safeArea} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10, backgroundColor: '#0C0D0B' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar calendario y volver" onPress={() => router.back()} hitSlop={12} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#20221D', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#E8FF64', fontSize: 23, lineHeight: 26 }}>‹</Text></Pressable>
        <Text style={{ color: '#F3F4EE', fontSize: 15, fontWeight: '800', marginLeft: 12 }}>Calendario y racha</Text>
      </View>
      <NutraRefreshScrollView onRefresh={() => setPullRefreshKey((key) => key + 1)} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.eyebrow}>NUTRA  /  CONSTANCIA</Text>
        <Text style={styles.title}>Tu racha</Text>
        <Text style={styles.subtitle}>Cada día cuenta. Tu ritmo lo marcas tú.</Text>

        <View style={styles.calendarCard}>
          <View style={styles.calendarHeader}>
            <View>
              <Text style={styles.calendarKicker}>REGISTRO DE COMIDAS</Text>
              <Text style={styles.calendarTitle}>{calendarTitle}</Text>
            </View>
            <View style={styles.calendarArrows}>
              <Pressable accessibilityLabel="Periodo anterior" style={styles.arrowButton} onPress={() => moveCalendar(-1)}><Text style={styles.arrowText}>‹</Text></Pressable>
              <Pressable accessibilityLabel="Periodo siguiente" style={styles.arrowButton} onPress={() => moveCalendar(1)}><Text style={styles.arrowText}>›</Text></Pressable>
            </View>
          </View>

          <View style={styles.modeTabs}>
            {([
              ['week', 'Semana'],
              ['month', 'Mes'],
              ['year', 'Año'],
            ] as const).map(([mode, label]) => (
              <Pressable key={mode} onPress={() => setCalendarMode(mode)} style={[styles.modeTab, calendarMode === mode && styles.modeTabActive]}>
                <Text style={[styles.modeText, calendarMode === mode && styles.modeTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {calendarMode === 'week' && (
            <>
              <View style={styles.weekGrid}>
                {week.slice(0, -1).map(({ key }, index) => loggedDays.has(key) && loggedDays.has(week[index + 1].key) ? (
                  <View key={`week-link-${key}`} pointerEvents="none" style={[styles.weekRangeBand, { left: `${(index + 0.5) / 7 * 100}%`, width: `${100 / 7}%` }]} />
                ) : null)}
                {week.map(({ date, key }, index) => {
                  const logged = loggedDays.has(key);
                  const today = key === dayKey(new Date());
                  const previousLoggedInRow = index > 0 && loggedDays.has(week[index - 1].key);
                  const nextLoggedInRow = index < week.length - 1 && loggedDays.has(week[index + 1].key);
                  const inRun = logged && (previousLoggedInRow || nextLoggedInRow);
                  const endpoint = logged && (!previousLoggedInRow || !nextLoggedInRow);
                  return (
                    <View key={key} style={styles.weekCell}>
                      <Text style={[styles.weekLabel, today && styles.weekLabelToday]}>{['L', 'M', 'X', 'J', 'V', 'S', 'D'][((date.getDay() + 6) % 7)]}</Text>
                      <View style={[styles.weekDate, today && styles.weekDateToday, inRun && styles.weekDateInRange, endpoint && styles.weekDateEndpoint, key === latestLoggedDay && styles.weekDateLatest]}><Text style={[styles.weekDateText, today && styles.weekDateTextToday, inRun && styles.weekDateTextInRange, endpoint && styles.weekDateTextEndpoint]}>{date.getDate()}</Text></View>
                      <View style={[styles.dayDot, logged && styles.dayDotLogged]} />
                    </View>
                  );
                })}
              </View>
            </>
          )}

          {calendarMode === 'month' && (
            <>
              <View style={styles.monthWeekdays}>{['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((label, index) => <Text key={`${label}-${index}`} style={styles.monthWeekday}>{label}</Text>)}</View>
              <View style={styles.monthGrid}>
                {month.map((date, index) => {
                  if (!date) return <View key={`empty-${index}`} style={styles.monthCell} />;
                  const key = dayKey(date);
                  const today = key === dayKey(new Date());
                  const logged = loggedDays.has(key);
                  const previousLoggedInRow = index % 7 > 0 && Boolean(month[index - 1] && loggedDays.has(dayKey(month[index - 1]!)));
                  const nextLoggedInRow = index < month.length - 1 && Math.floor(index / 7) === Math.floor((index + 1) / 7) && Boolean(month[index + 1] && loggedDays.has(dayKey(month[index + 1]!)));
                  const inRun = logged && (previousLoggedInRow || nextLoggedInRow);
                  const endpoint = logged && (!previousLoggedInRow || !nextLoggedInRow);
                  return (
                    <View key={key} style={styles.monthCell}>
                      {logged && nextLoggedInRow && <View pointerEvents="none" style={styles.monthRangeBand} />}
                      <View style={[styles.monthDate, today && styles.monthDateToday, inRun && styles.monthDateInRange, endpoint && styles.monthDateEndpoint, key === latestLoggedDay && styles.monthDateLatest]}>
                        <Text style={[styles.monthDateText, today && styles.monthDateTextToday, logged && !today && styles.monthDateTextLogged, inRun && styles.monthDateTextInRange, endpoint && styles.monthDateTextEndpoint]}>{date.getDate()}</Text>
                        <View style={[styles.monthDot, logged && styles.monthDotLogged, logged && today && styles.monthDotOnToday]} />
                      </View>
                    </View>
                  );
                })}
              </View>
            </>
          )}

          {calendarMode === 'year' && (
            <View style={styles.yearGrid}>
              {yearMonths.map((monthIndex) => {
                const first = new Date(year, monthIndex, 1, 12);
                const days = monthCells(year, monthIndex);
                const name = first.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '');
                const monthLoggedCount = days.filter((date) => date && loggedDays.has(dayKey(date))).length;
                return (
                  <Pressable key={monthIndex} style={styles.yearMonth} onPress={() => { setCalendarCursor(first); setCalendarMode('month'); }}>
                    <View style={styles.yearMonthHeading}>
                      <Text style={styles.yearMonthName}>{name}</Text>
                      {!!monthLoggedCount && <View style={styles.yearMonthBadge}><Text style={styles.yearMonthBadgeText}>{monthLoggedCount}</Text></View>}
                    </View>
                    <View style={styles.yearMonthDays}>
                      {days.map((date, index) => {
                        if (!date) return <View key={`e-${index}`} style={styles.yearDayCell} />;
                        const logged = loggedDays.has(dayKey(date));
                        const previousLoggedInRow = index % 7 > 0 && Boolean(days[index - 1] && loggedDays.has(dayKey(days[index - 1]!)));
                        const nextLoggedInRow = index < days.length - 1 && Math.floor(index / 7) === Math.floor((index + 1) / 7) && Boolean(days[index + 1] && loggedDays.has(dayKey(days[index + 1]!)));
                        const inRun = logged && (previousLoggedInRow || nextLoggedInRow);
                        const endpoint = logged && (!previousLoggedInRow || !nextLoggedInRow);
                        return <View key={dayKey(date)} style={[styles.yearDayCell, inRun && styles.yearDayRangeCell, endpoint && styles.yearDayRangeStart, dayKey(date) === latestLoggedDay && styles.yearDayLatest]}>{logged && nextLoggedInRow && <View pointerEvents="none" style={styles.yearDayLink} />}<Text style={[styles.yearDayText, logged && styles.yearDayTextLogged, inRun && styles.yearDayTextInRange, endpoint && styles.yearDayTextEndpoint]}>{date.getDate()}</Text><View style={[styles.yearDayDot, logged && styles.yearDayDotLogged]} /></View>;
                      })}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={styles.legend}>
            <View style={styles.legendDot} />
            <Text style={styles.legendText}>Día con comida registrada</Text>
          </View>
        </View>

        <View style={styles.streakPanel}>
          <View style={styles.panelTopline}>
            <Text style={styles.panelKicker}>RACHA ACTUAL</Text>
            <View style={styles.liveBadge}><View style={styles.liveDot} /><Text style={styles.liveText}>EN MARCHA</Text></View>
          </View>
          <View style={styles.streakNumberRow}>
            <Animated.View style={[styles.flameGraphic, {
              opacity: flameIgnition.interpolate({ inputRange: [0, 0.24, 1], outputRange: [0.2, 1, 1] }),
              transform: [
                { scale: flameIgnition.interpolate({ inputRange: [0, 0.24, 1], outputRange: [0.45, 1.12, 1] }) },
                { translateY: flameIgnition.interpolate({ inputRange: [0, 0.24, 1], outputRange: [6, -2, 0] }) },
                { translateX: flameFlicker.interpolate({ inputRange: [0, 0.28, 0.78, 1], outputRange: [0, -0.6, 0.4, 0] }) },
                { skewX: flameFlicker.interpolate({ inputRange: [0, 0.28, 0.78, 1], outputRange: ['0deg', '4deg', '-3deg', '0deg'] }) },
                { rotate: flameFlicker.interpolate({ inputRange: [0, 0.28, 0.78, 1], outputRange: ['-1deg', '0.7deg', '-0.5deg', '-1deg'] }) },
                { scaleX: flameFlicker.interpolate({ inputRange: [0, 0.28, 0.78, 1], outputRange: [0.99, 1.015, 0.995, 1.01] }) },
                { scaleY: flameFlicker.interpolate({ inputRange: [0, 0.28, 0.78, 1], outputRange: [1.01, 0.985, 1.015, 0.99] }) },
              ],
            }]}>
              <Image source={require('../../assets/images/streak-flame.png')} style={styles.flameImage} contentFit="contain" />
            </Animated.View>
            <Text style={styles.streakNumber}>{streak}</Text>
            <View style={styles.streakTextBlock}>
              <Text style={styles.streakUnit}>{streak === 1 ? 'día seguido' : 'días seguidos'}</Text>
              <Text style={styles.streakNudge}>Abre Nutra cada día para conservar tu racha.</Text>
            </View>
          </View>
          <Text style={styles.weekCaption}>TU CONSTANCIA, DÍA A DÍA</Text>
        </View>

        <View style={styles.recordCard}>
          <View style={styles.recordIcon}><Text style={styles.recordIconText}>↗</Text></View>
          <View style={styles.recordCopy}>
            <Text style={styles.recordLabel}>MEJOR RACHA</Text>
            <Text style={styles.recordCaption}>Tu récord personal</Text>
          </View>
          <Text style={styles.recordValue}>{bestStreak}<Text style={styles.recordUnit}> días</Text></Text>
        </View>

        <View style={styles.tipCard}>
          <Text style={styles.tipKicker}>UN HÁBITO A LA VEZ</Text>
          <Text style={styles.tipText}>No hace falta que el día sea perfecto. Entra, registra Tu racha y vuelve mañana.</Text>
        </View>
      </NutraRefreshScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#10110F' },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 20, paddingBottom: Platform.OS === 'web' ? 148 : 40 },
  eyebrow: { color: '#9B9D94', fontSize: 9, letterSpacing: 1.8, fontWeight: '800' },
  title: { color: '#F3F4EE', fontSize: 30, fontWeight: '700', letterSpacing: -0.7, marginTop: 8 },
  subtitle: { color: '#9B9D94', fontSize: 12, marginTop: 6, marginBottom: 19 },
  calendarCard: { backgroundColor: '#1A1B19', borderRadius: 22, borderWidth: 1, borderColor: '#30312C', padding: 15, marginBottom: 16 },
  calendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  calendarKicker: { color: '#9B9D94', fontSize: 8, letterSpacing: 1.3, fontWeight: '800' },
  calendarTitle: { color: '#F3F4EE', fontSize: 18, fontWeight: '700', marginTop: 4, textTransform: 'capitalize' },
  calendarArrows: { flexDirection: 'row', gap: 7 },
  arrowButton: { width: 32, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#262723' },
  arrowText: { color: '#E8FF64', fontSize: 21, lineHeight: 23 },
  modeTabs: { flexDirection: 'row', backgroundColor: '#121310', padding: 4, borderRadius: 13, marginBottom: 17 },
  modeTab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  modeTabActive: { backgroundColor: '#E8FF64' },
  modeText: { color: '#92948A', fontSize: 10, fontWeight: '600' },
  modeTextActive: { color: '#202119', fontWeight: '800' },
  weekGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5, position: 'relative' },
  weekRangeBand: { position: 'absolute', top: 19, height: 38, borderRadius: 0, backgroundColor: '#E8FF6430' },
  weekCell: { flex: 1, alignItems: 'center', gap: 8 },
  weekLabel: { color: '#85877F', fontSize: 9, fontWeight: '700' },
  weekLabelToday: { color: '#E8FF64' },
  weekDate: { width: 34, height: 38, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#222320' },
  weekDateToday: { backgroundColor: '#E8FF64' },
  weekDateInRange: { backgroundColor: 'transparent' },
  weekDateEndpoint: { backgroundColor: '#E8FF64' },
  weekDateLatest: { backgroundColor: '#E8FF64' },
  weekDateText: { color: '#E4E5DF', fontSize: 11, fontWeight: '600' },
  weekDateTextToday: { color: '#202119', fontWeight: '800' },
  weekDateTextInRange: { color: '#E8FF64' },
  weekDateTextEndpoint: { color: '#202119', fontWeight: '800' },
  dayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'transparent', borderWidth: 0.8, borderColor: '#73794A' },
  dayDotLogged: { backgroundColor: '#E8FF64' },
  monthWeekdays: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 8 },
  monthWeekday: { width: '14.28%', color: '#85877F', fontSize: 9, fontWeight: '700', textAlign: 'center' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  monthCell: { width: '14.28%', height: 39, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  monthRangeBand: { position: 'absolute', left: '50%', width: '100%', top: 1, height: 36, backgroundColor: '#E8FF6430' },
  monthDate: { width: 31, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 15 },
  monthDateToday: { backgroundColor: '#292B22' },
  monthDateInRange: { backgroundColor: 'transparent', borderWidth: 0 },
  monthDateEndpoint: { backgroundColor: '#E8FF64', borderColor: '#E8FF64' },
  monthDateLatest: { backgroundColor: '#E8FF64', borderColor: '#E8FF64' },
  monthDateText: { color: '#DADBD4', fontSize: 10 },
  monthDateTextLogged: { color: '#E8FF64', fontWeight: '800' },
  monthDateTextToday: { color: '#F3F4EE', fontWeight: '800' },
  monthDateTextInRange: { color: '#E8FF64', fontWeight: '700' },
  monthDateTextEndpoint: { color: '#202119', fontWeight: '800' },
  monthDot: { position: 'absolute', bottom: 2, width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent', borderWidth: 0.8, borderColor: '#73794A' },
  monthDotLogged: { backgroundColor: '#E8FF64' },
  monthDotOnToday: { backgroundColor: '#E8FF64' },
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 },
  yearMonth: { width: '31.7%', padding: 7, borderRadius: 12, backgroundColor: '#20211F' },
  yearMonthHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 },
  yearMonthName: { color: '#E4E5DF', fontSize: 9, fontWeight: '700', textTransform: 'capitalize' },
  yearMonthBadge: { minWidth: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8FF64' },
  yearMonthBadgeText: { color: '#202119', fontSize: 7, fontWeight: '800' },
  yearMonthDays: { flexDirection: 'row', flexWrap: 'wrap' },
  yearDayCell: { width: '14.2857%', height: 16, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  yearDayRangeCell: { backgroundColor: 'transparent' },
  yearDayRangeStart: { backgroundColor: '#E8FF64', borderRadius: 6 },
  yearDayLatest: { backgroundColor: '#E8FF64', borderRadius: 6 },
  yearDayLink: { position: 'absolute', left: '50%', width: '100%', top: 0, height: 16, borderRadius: 0, backgroundColor: '#E8FF6430' },
  yearDayText: { color: '#888A82', fontSize: 7 },
  yearDayTextLogged: { color: '#E8FF64', fontWeight: '900' },
  yearDayTextInRange: { color: '#E8FF64' },
  yearDayTextEndpoint: { color: '#202119', fontWeight: '900' },
  yearDayDot: { position: 'absolute', bottom: 1, width: 3, height: 3, borderRadius: 2, backgroundColor: 'transparent', borderWidth: 0.6, borderColor: '#73794A' },
  yearDayDotLogged: { backgroundColor: '#E8FF64' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 13 },
  legendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#E8FF64' },
  legendText: { color: '#92948A', fontSize: 8 },
  streakPanel: { backgroundColor: '#1A1B19', borderRadius: 22, borderWidth: 1, borderColor: '#30312C', padding: 18 },
  panelTopline: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelKicker: { color: '#E8FF64', fontSize: 9, letterSpacing: 1.5, fontWeight: '800' },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#292B22', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#E8FF64' },
  liveText: { color: '#E8FF64', fontSize: 8, letterSpacing: 0.8, fontWeight: '800' },
  streakNumberRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 17, marginBottom: 13 },
  flameGraphic: { width: 68, height: 62, alignItems: 'center', justifyContent: 'center' },
  flameImage: { width: '100%', height: '100%' },
  streakNumber: { color: '#F3F4EE', fontSize: 54, lineHeight: 60, fontWeight: '700', letterSpacing: -2 },
  streakTextBlock: { flex: 1 },
  streakUnit: { color: '#E4E5DF', fontSize: 14, fontWeight: '700' },
  streakNudge: { color: '#92948A', fontSize: 10, lineHeight: 15, marginTop: 5 },
  weekCaption: { color: '#85877F', fontSize: 8, letterSpacing: 1.4, fontWeight: '800', textAlign: 'center', marginTop: 6 },
  recordCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, padding: 15, borderRadius: 18, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C' },
  recordIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' },
  recordIconText: { color: '#E8FF64', fontSize: 21, fontWeight: '800' },
  recordCopy: { flex: 1 },
  recordLabel: { color: '#E4E5DF', fontSize: 9, letterSpacing: 1.2, fontWeight: '800' },
  recordCaption: { color: '#92948A', fontSize: 10, marginTop: 4 },
  recordValue: { color: '#F3F4EE', fontSize: 18, fontWeight: '800' },
  recordUnit: { color: '#9B9D94', fontSize: 10, fontWeight: '600' },
  tipCard: { marginTop: 13, padding: 16, borderRadius: 18, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C' },
  tipKicker: { color: '#E8FF64', fontSize: 8, letterSpacing: 1.4, fontWeight: '800' },
  tipText: { color: '#C6C7C0', fontSize: 11, lineHeight: 18, marginTop: 8 },
});
