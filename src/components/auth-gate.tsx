import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Animated,
  Alert,
  Easing,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';
import { SymbolView } from 'expo-symbols';
import * as SecureStore from './nutra-secure-store';
import { NutraText as Text, useNutraFonts } from './NutraText';
import {
  AUTH_SESSION_KEY,
  authenticateLocalEmailAccount,
  createLocalEmailAccount,
  isLocalEmailAccountRegistered,
  LocalEmailAccount,
  PersonalizationData,
  restoreLocalAccountSession,
  resumePendingCloudEmailSignup,
  savePersonalizationData,
  saveLocalAccountSession,
  loadLocalePreferences,
  isSupabaseConfigured,
  resendCloudSignupEmail,
  restorePendingCloudSignup,
  sendPasswordRecoveryCode,
  verifyPasswordRecoveryCode,
  signInCloudEmailAccount,
  startCloudEmailSignup,
  updateCloudAccountPassword,
} from './auth-session';
import { dietaryPatterns } from '../data/socialRecipes';
import { getAppLanguage, setAppLanguage, translateText, type AppLanguage, type MeasurementSystem } from './locale';
import { supportedLanguages } from './locale';
import { PreferenceDropdown } from './PreferenceDropdown';
import { intentionOptions } from '../data/intentionOptions';

function showAuthAlert(title: string, message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert['alert'](title, message);
}

const colors = {
  background: '#0C0D0B',
  surface: '#151612',
  raised: '#20211C',
  text: '#F1F2EB',
  muted: '#92958A',
  green: '#DFFF70',
  border: '#2B2D26',
};

const introduction = [
  {
    kicker: '01 — REGISTRA',
    title: 'Come con más claridad.',
    body: 'Añade tus comidas y entiende qué aportan, sin perder de vista el conjunto.',
  },
  {
    kicker: '02 — OBSERVA',
    title: 'El progreso también es pequeño.',
    body: 'Sigue tus tendencias y hábitos de un vistazo. Sin juicios ni rachas obligatorias.',
  },
  {
    kicker: '03 — PERSONALIZA',
    title: 'Tu punto de partida, a tu manera.',
    body: 'Cuéntanos lo esencial. Nutra prepara una referencia que podrás cambiar cuando quieras.',
  },
  {
    kicker: '04 — SI USAS INSULINA',
    title: 'Carbohidratos y pauta de insulina.',
    body: 'Registra los carbohidratos de cada comida y guarda la pauta de insulina indicada por tu profesional para consultarla en Hoy. Nutra no convierte gramos en unidades, no mide glucosa ni modifica dosis. Sigue siempre las instrucciones de tu equipo de salud.',
  },
  {
    kicker: '05 — MIRA EL CAMBIO',
    title: 'Los hábitos se entienden mejor con perspectiva.',
    body: 'Explora una vista de ejemplo para descubrir cómo Nutra convierte registros diarios en una tendencia fácil de leer.',
  },
];

type AuthGateProps = { onAuthenticated: () => void; passwordRecoveryEmail?: string | null };
type AuthScreen = 'welcome' | 'login' | 'signup' | 'preferences' | 'intro' | 'onboarding' | 'verifyEmail' | 'forgotPassword' | 'verifyRecovery' | 'resetPassword';
type Intention = PersonalizationData['intention'];
type BiologicalSex = PersonalizationData['biologicalSex'];
type ActivityLevel = PersonalizationData['activityLevel'];
type DietaryPattern = PersonalizationData['dietaryPattern'];

function calculateDailyGoals(age: number, biologicalSex: BiologicalSex, heightCm: number, weightKg: number, activityLevel: ActivityLevel, intention: Intention) {
  const restingEnergy = 10 * weightKg + 6.25 * heightCm - 5 * age + (biologicalSex === 'male' ? 5 : biologicalSex === 'female' ? -161 : -78);
  const activityFactors: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725 };
  const maintenance = restingEnergy * activityFactors[activityLevel];
  const calories = Math.round(Math.max(restingEnergy, maintenance * (intention === 'lose' ? 0.9 : intention === 'gain' ? 1.05 : 1)) / 10) * 10;
  return {
    calories,
    protein: Math.round((calories * 0.2) / 4),
    fat: Math.round((calories * 0.3) / 9),
    carbs: Math.round((calories * 0.5) / 4),
  };
}

function Button({ title, onPress, secondary = false }: { title: string; onPress: () => void; secondary?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.button, secondary && styles.buttonSecondary, pressed && styles.pressed]}>
      <Text style={[styles.buttonText, secondary && styles.buttonSecondaryText]}>{title}</Text>
    </Pressable>
  );
}

function ProviderButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.providerButton, pressed && styles.pressed]}>
      <SymbolView name={{ ios: 'apple.logo' }} fallback={<Text style={styles.appleMark}></Text>} tintColor={colors.text} size={19} />
      <Text style={styles.providerText}>Continuar con Apple</Text>
    </Pressable>
  );
}

function ChoiceCard({ title, detail, icon, selected, onPress }: { title: string; detail: string; icon: string; selected: boolean; onPress: () => void }) {
  return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.choiceCard, selected && styles.choiceCardSelected, pressed && styles.pressed]}>
        <Text style={[styles.choiceIconText, selected && styles.choiceIconSelected]}>{icon}</Text>
        <View style={styles.choiceCopy}><Text style={styles.choiceTitle}>{title}</Text><Text style={styles.choiceDetail}>{detail}</Text></View>
        <View style={[styles.choiceRadio, selected && styles.choiceRadioSelected]}>{selected && <View style={styles.choiceRadioDot} />}</View>
      </Pressable>
  );
}

function FeatureArtwork({ slide, motion }: { slide: number; motion: Animated.Value }) {
  const rise = motion.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  const fade = motion.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] });
  return (
    <View style={styles.artStage}>
      <Animated.View style={[styles.artMainCard, { opacity: fade, transform: [{ translateY: rise }] }]}>
        {slide === 0 ? (
          <>
            <View style={styles.artFoodHeader}><Text style={styles.artTinyLabel}>COMIDA REGISTRADA</Text><Text style={styles.artFoodTime}>13:24</Text></View>
            <View style={styles.foodPlate}>
              <View style={styles.foodBase} />
              <View style={styles.foodGreens} />
              <View style={styles.foodGrains} />
              <View style={styles.foodTomatoOne} />
              <View style={styles.foodTomatoTwo} />
              <View style={styles.foodAvocado}><View style={styles.foodAvocadoSeed} /></View>
              <View style={styles.foodHerbOne} /><View style={styles.foodHerbTwo} /><View style={styles.foodHerbThree} />
            </View>
            <View style={styles.artFoodFooter}><View><Text style={styles.artMealTitle}>Bowl verde</Text><Text style={styles.artMealSub}>Arroz · aguacate · verduras</Text></View><View style={styles.foodAddMark}><Text style={styles.foodAddText}>＋</Text></View></View>
          </>
        ) : slide === 1 ? (
          <>
            <Text style={styles.artTinyLabel}>TU SEMANA · CALORÍAS</Text>
            <View style={styles.progressNumberRow}><Text style={styles.progressNumber}>1,460</Text><Text style={styles.progressGoal}>/ 1,900 kcal</Text></View>
            <View style={styles.progressTrack}><View style={[styles.progressFill, { width: '76%' }]} /></View>
            <View style={styles.artChart}><View style={[styles.chartBar, { height: 38 }]} /><View style={[styles.chartBar, { height: 58 }]} /><View style={[styles.chartBar, { height: 45 }]} /><View style={[styles.chartBar, { height: 72 }]} /><View style={[styles.chartBar, styles.chartBarToday, { height: 55 }]} /><View style={[styles.chartBar, { height: 31 }]} /><View style={[styles.chartBar, { height: 47 }]} /></View>
            <View style={styles.chartDays}><Text style={styles.chartDay}>L</Text><Text style={styles.chartDay}>M</Text><Text style={styles.chartDay}>X</Text><Text style={styles.chartDay}>J</Text><Text style={styles.chartDayActive}>V</Text><Text style={styles.chartDay}>S</Text><Text style={styles.chartDay}>D</Text></View>
          </>
        ) : slide === 2 ? (
          <>
            <Text style={styles.artTinyLabel}>EJEMPLO DE UN DÍA</Text>
            <Text style={styles.dayPlanTitle}>Tu rutina, en contexto.</Text>
            <View style={styles.dayPlanList}>
              <View style={styles.dayPlanRow}><View style={styles.dayPlanTime}><Text style={styles.dayPlanTimeText}>08:00</Text><View style={styles.dayPlanDot} /><View style={styles.dayPlanConnector} /></View><View style={styles.dayPlanCopy}><Text style={styles.dayPlanName}>Desayuno</Text><Text style={styles.dayPlanHint}>Ideas acordes a tus preferencias</Text></View></View>
              <View style={styles.dayPlanRow}><View style={styles.dayPlanTime}><Text style={styles.dayPlanTimeText}>14:00</Text><View style={styles.dayPlanDot} /><View style={styles.dayPlanConnector} /></View><View style={styles.dayPlanCopy}><Text style={styles.dayPlanName}>Comida</Text><Text style={styles.dayPlanHint}>Registra lo que disfrutas</Text></View></View>
              <View style={styles.dayPlanRow}><View style={styles.dayPlanTime}><Text style={styles.dayPlanTimeText}>18:00</Text><View style={styles.dayPlanDotLast} /></View><View style={styles.dayPlanCopy}><Text style={styles.dayPlanName}>Tu objetivo</Text><Text style={styles.dayPlanHint}>Se adapta a tu intención</Text></View></View>
            </View>
            <Text style={styles.planFootnote}>Flexible por diseño. Editable cuando quieras.</Text>
          </>
        ) : slide === 3 ? (
          <>
            <View style={styles.insulinArtworkHeader}>
              <View style={styles.insulinArtworkMark}><Text style={styles.insulinArtworkMarkText}>+</Text></View>
              <View style={styles.insulinArtworkHeading}>
                <Text style={styles.insulinArtworkEyebrow}>APOYO PARA DIABETES</Text>
                <Text style={styles.insulinArtworkTitle}>INSULINA</Text>
              </View>
              <View style={styles.insulinOptionalBadge}><Text style={styles.insulinOptionalText}>OPCIONAL</Text></View>
            </View>
            <View style={styles.insulinArtworkDivider} />
            <View style={styles.insulinArtworkContent}>
              <View style={styles.insulinCarbPanel}>
                <Text style={styles.insulinCarbLabel}>CARBOHIDRATOS</Text>
                <Text style={styles.insulinCarbValue}>45<Text style={styles.insulinCarbUnit}> g</Text></Text>
                <Text style={styles.insulinCarbMeal}>Comida registrada</Text>
              </View>
              <View style={styles.insulinPenStage}>
                <View style={styles.insulinPen}>
                  <View style={styles.insulinPenButton} />
                  <View style={styles.insulinPenBody}><View style={styles.insulinPenWindow}><View style={styles.insulinPenDoseMark} /></View></View>
                  <View style={styles.insulinPenGrip} />
                  <View style={styles.insulinPenNeedle} />
                </View>
              </View>
            </View>
            <View style={styles.insulinPlanBadge}><Text style={styles.insulinPlanBadgeText}>PAUTA PERSONAL · LA CONFIGURAS TÚ</Text></View>
          </>
        ) : (
          <>
            <Text style={styles.artTinyLabel}>TENDENCIA · EJEMPLO VISUAL</Text>
            <Text style={styles.graphTitle}>Seguimiento semanal</Text>
            <ComparisonLineChart />
            <View style={styles.graphLegend}>
              <View style={styles.graphLegendItem}><View style={styles.legendNutra} /><Text style={styles.legendText}>Nutra</Text></View>
              <View style={styles.graphLegendItem}><View style={styles.legendOther} /><Text style={styles.legendText}>Otras apps</Text></View>
            </View>
          </>
        )}
      </Animated.View>
    </View>
  );
}

function ComparisonLineChart() {
  const [chartWidth, setChartWidth] = useState(0);
  const chartHeight = 104;
  const inset = 7;
  const series = [
    { key: 'nutra', values: [], color: colors.green },
    { key: 'other', values: [14, 25, 21, 37, 30, 43, 39], color: '#777A70' },
  ];
  const pointsFor = (values: number[]) => values.map((value, index) => ({
    x: inset + ((chartWidth - inset * 2) / (values.length - 1)) * index,
    y: chartHeight - inset - ((chartHeight - inset * 2) * value) / 100,
  }));
  const curveFor = (anchors: { x: number; y: number }[]) => anchors.slice(0, -1).flatMap((point, index) => {
    const previous = anchors[Math.max(index - 1, 0)];
    const next = anchors[index + 1];
    const following = anchors[Math.min(index + 2, anchors.length - 1)];
    return Array.from({ length: 8 }, (_, sample) => {
      const t = sample / 8;
      const t2 = t * t;
      const t3 = t2 * t;
      const interpolate = (p0: number, p1: number, p2: number, p3: number) => 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      return { x: interpolate(previous.x, point.x, next.x, following.x), y: interpolate(previous.y, point.y, next.y, following.y) };
    });
  }).concat(anchors[anchors.length - 1]);

  return (
    <View style={styles.chartBlock}>
      <Text style={styles.graphAxisTitle}>REGISTROS COMPLETADOS · %</Text>
      <View style={styles.chartFrame}>
        <View style={styles.chartYAxis}><Text style={styles.chartAxisValue}>100</Text><Text style={styles.chartAxisValue}>50</Text><Text style={styles.chartAxisValue}>0</Text></View>
        <View style={styles.comparisonChart} onLayout={(event) => setChartWidth(event.nativeEvent.layout.width)}>
          {[0, 1, 2].map((line) => <View key={line} style={[styles.chartGridLine, { top: `${line * 50}%` }]} />)}
          {chartWidth > 0 && series.map((item) => {
            const anchors = item.key === 'nutra'
              ? Array.from({ length: 57 }, (_, index) => {
                const progress = index / 56;
                const value = 18 + 78 * (1 - (1 - progress) * (1 - progress));
                return {
                  x: inset + (chartWidth - inset * 2) * progress,
                  y: chartHeight - inset - ((chartHeight - inset * 2) * value) / 100,
                };
              })
              : pointsFor(item.values);
            const points = item.key === 'nutra' ? anchors : curveFor(anchors);
            return <View key={item.key} pointerEvents="none" style={StyleSheet.absoluteFill}>
              {points.slice(0, -1).map((point, index) => {
                const next = points[index + 1];
                const dx = next.x - point.x;
                const dy = next.y - point.y;
                const length = Math.sqrt(dx * dx + dy * dy);
                const angle = `${Math.atan2(dy, dx) * (180 / Math.PI)}deg`;
                return <View key={`${item.key}-segment-${index}`} style={[styles.chartLine, { left: (point.x + next.x - length) / 2, top: (point.y + next.y - 2.5) / 2, width: length + 0.6, backgroundColor: item.color, transform: [{ rotate: angle }] }]} />;
              })}
            </View>;
          })}
        </View>
      </View>
      <View style={styles.chartAxisLabels}><Text style={styles.chartDay}>Día 1</Text><Text style={styles.chartDay}>Día 4</Text><Text style={styles.chartDay}>Día 7</Text></View>
    </View>
  );
}

function JourneyProgress({ step }: { step: number }) {
  const total = introduction.length + 6;
  const [progress] = useState(() => new Animated.Value(((step + 1) / total) * 100));
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: ((step + 1) / total) * 100, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [progress, step, total]);
  return (
    <View style={styles.journeyProgress}>
      <View style={styles.journeyProgressLabels}>
        <Text style={styles.introCounter}>NUTRA <Text style={styles.progressDot}>/</Text> {step < introduction.length ? 'DESCUBRE' : 'A TU MEDIDA'}</Text>
        <Text style={styles.introCounter}>{String(step + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</Text>
      </View>
      <View style={styles.journeyTrack}>
        <Animated.View style={[styles.journeySegmentFill, { width: progress.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }]} />
      </View>
    </View>
  );
}

function Input({ label, value, onChangeText, placeholder, secureTextEntry, keyboardType }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'decimal-pad';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={translateText(placeholder)}
        placeholderTextColor={colors.muted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />
    </View>
  );
}

export default function AuthGate({ onAuthenticated, passwordRecoveryEmail }: AuthGateProps) {
  const fontsLoaded = useNutraFonts();
  const [screen, setScreen] = useState<AuthScreen>(() => passwordRecoveryEmail ? 'resetPassword' : 'welcome');
  const [language, setLanguage] = useState<AppLanguage>(getAppLanguage());
  const [measurementSystem, setMeasurementSystem] = useState<MeasurementSystem>('metric');
  const [slide, setSlide] = useState(0);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [dietaryPattern, setDietaryPattern] = useState<DietaryPattern | null>(null);
  const [checkingSession, setCheckingSession] = useState(!passwordRecoveryEmail);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(passwordRecoveryEmail ?? '');
  const [password, setPassword] = useState('');
  const [resumePassword, setResumePassword] = useState('');
  const [showResumePassword, setShowResumePassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [emailAccount, setEmailAccount] = useState<LocalEmailAccount | null>(null);
  const [pendingEmailSignup, setPendingEmailSignup] = useState(false);
  const [pendingAppleAccountId, setPendingAppleAccountId] = useState<string | null>(null);
  const [providerBusy, setProviderBusy] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const pendingSignupAttempt = useRef(false);
  const [intention, setIntention] = useState<Intention | null>(null);
  const [age, setAge] = useState('');
  const [biologicalSex, setBiologicalSex] = useState<BiologicalSex | null>(null);
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | null>(null);
  const [artworkMotion] = useState(() => new Animated.Value(0));
  const [sceneMotion] = useState(() => new Animated.Value(1));

  const tryResumeConfirmedSignup = useCallback(async () => {
    if (pendingSignupAttempt.current) return;
    pendingSignupAttempt.current = true;
    setFormBusy(true);
    try {
      const account = await resumePendingCloudEmailSignup(password || resumePassword);
      if (account) {
        setEmailAccount(account);
        setPendingEmailSignup(false);
        onAuthenticated();
      } else {
        if (!password && !resumePassword) setShowResumePassword(true);
        setAuthNotice('Aún no se pudo completar. Si la app se reinició, escribe la contraseña de tu cuenta y vuelve a intentarlo.');
      }
    } catch {
      setAuthNotice('No se pudo comprobar la confirmación. Vuelve a intentarlo en unos segundos.');
    } finally {
      setFormBusy(false);
      pendingSignupAttempt.current = false;
    }
  }, [onAuthenticated, password, resumePassword]);

  useEffect(() => {
    sceneMotion.setValue(0);
    const entrance = Animated.timing(sceneMotion, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    entrance.start();
    return () => entrance.stop();
  }, [screen, slide, onboardingStep, sceneMotion]);

  useEffect(() => {
    artworkMotion.setValue(0);
    const animation = Animated.timing(artworkMotion, { toValue: 1, duration: 460, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [artworkMotion, slide]);

  useEffect(() => {
    let mounted = true;
    if (passwordRecoveryEmail) {
      return () => { mounted = false; };
    }
    // La restauración de sesión no debe dejar la web bloqueada indefinidamente.
    // Si SecureStore no responde en un navegador, mostramos el acceso igualmente.
    const sessionFallback = setTimeout(() => {
      if (mounted) setCheckingSession(false);
    }, 2500);
    SecureStore.getItemAsync(AUTH_SESSION_KEY)
      .then(async (value) => {
        if (!mounted) return;
        if (value === 'complete' && !isSupabaseConfigured) {
          onAuthenticated();
          return;
        }
        // When Supabase is configured, only a server-validated Auth user can
        // restore a session. Legacy local-only sessions must never unlock routes.
        const account = isSupabaseConfigured
          ? await restoreLocalAccountSession()
          : value && value !== 'complete' ? await restoreLocalAccountSession() : null;
        if (mounted && account) {
          const preferences = await loadLocalePreferences();
          if (preferences) { setLanguage(preferences.language); setAppLanguage(preferences.language); setMeasurementSystem(preferences.measurementSystem); }
          setEmailAccount(account);
          onAuthenticated();
        } else if (mounted && value) {
          await SecureStore.deleteItemAsync(AUTH_SESSION_KEY);
        }
        if (mounted && !account) {
          const pendingSignup = await restorePendingCloudSignup();
          if (mounted && pendingSignup) {
            setEmail(pendingSignup.account.email);
            setName(pendingSignup.account.name);
            setPendingEmailSignup(true);
            setScreen('verifyEmail');
            void tryResumeConfirmedSignup();
          }
        }
      })
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(sessionFallback);
        if (mounted) setCheckingSession(false);
      });
    return () => {
      mounted = false;
      clearTimeout(sessionFallback);
    };
  }, [onAuthenticated, passwordRecoveryEmail, tryResumeConfirmedSignup]);

  useEffect(() => {
    if (!pendingEmailSignup) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void tryResumeConfirmedSignup();
    });
    return () => subscription.remove();
  }, [pendingEmailSignup, tryResumeConfirmedSignup]);

  const finishSignIn = useCallback(async (account: LocalEmailAccount | null = emailAccount) => {
    try {
      if (account) await saveLocalAccountSession(account);
      else await SecureStore.setItemAsync(AUTH_SESSION_KEY, 'complete');
      onAuthenticated();
    } catch {
      showAuthAlert('No se pudo guardar la sesión', 'Inténtalo de nuevo. Tu cuenta y tus datos seguirán guardados en este teléfono.');
    }
  }, [emailAccount, onAuthenticated]);

  const completeProviderSignIn = useCallback(async (provider: 'Apple', accountId: string) => {
    const accountKey = `nutra.auth.${provider.toLowerCase()}.account`;
    try {
      const previousAccount = await SecureStore.getItemAsync(accountKey);
      if (previousAccount === accountId) {
        await finishSignIn();
      } else {
        setPendingAppleAccountId(accountId);
        setSlide(0);
        setScreen('preferences');
      }
    } catch {
      showAuthAlert('No se pudo revisar tu cuenta de Apple', 'Inténtalo de nuevo para continuar con la configuración de Nutra.');
    }
  }, [finishSignIn]);

  const continueWithApple = async () => {
    if (Platform.OS !== 'ios') {
      showAuthAlert('Apple está disponible en iPhone', 'Abre Nutra en un iPhone o iPad para continuar con Apple.');
      return;
    }
    setProviderBusy(true);
    try {
      if (!(await AppleAuthentication.isAvailableAsync())) {
        showAuthAlert('Apple no está disponible', 'Activa iCloud en este dispositivo e inténtalo de nuevo.');
        return;
      }
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!credential.identityToken) {
        showAuthAlert('No se pudo verificar Apple', 'Apple no devolvió una credencial válida. Inténtalo de nuevo.');
        return;
      }
      await completeProviderSignIn('Apple', credential.user);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'ERR_REQUEST_CANCELED') {
        showAuthAlert('No se pudo iniciar sesión con Apple', 'Comprueba tu conexión e inténtalo de nuevo.');
      }
    } finally {
      setProviderBusy(false);
    }
  };

  const continueWithProvider = () => {
    if (providerBusy) return;
    void continueWithApple();
  };

  const submitForm = async () => {
    if (formBusy) return;
    if (screen === 'signup' && !name.trim()) {
      showAuthAlert('Escribe tu nombre', 'Necesitamos tu nombre para crear el perfil.');
      return;
    }
    if (screen === 'signup' && !/^[a-zA-Z0-9_]{3,24}$/.test(username.trim())) {
      showAuthAlert('Nombre de usuario no válido', 'Usa entre 3 y 24 caracteres: letras, números o guion bajo.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || password.length < 6) {
      showAuthAlert('Revisa tus datos', 'Escribe un correo válido y una contraseña de al menos 6 caracteres.');
      return;
    }

    setFormBusy(true);
    try {
      if (screen === 'signup') {
        if (Platform.OS === 'web' && !isSupabaseConfigured) {
          showAuthAlert('Registro por correo no disponible', 'Nutra no está conectado a su servicio de cuentas. No se ha creado una cuenta ni enviado un enlace.');
          return;
        }
        if (!isSupabaseConfigured && await isLocalEmailAccountRegistered(email)) {
          showAuthAlert('Ese correo ya tiene cuenta', 'Inicia sesión con ese correo o utiliza otro para crear una cuenta.');
          return;
        }
        setPendingEmailSignup(true);
        setSlide(0);
        setScreen('preferences');
      } else {
        const account = isSupabaseConfigured
          ? await signInCloudEmailAccount(email, password)
          : await authenticateLocalEmailAccount(email, password);
        if (!account) {
          showAuthAlert('No se pudo iniciar sesión', 'Revisa el correo y la contraseña. Si todavía no tienes cuenta, créala primero.');
          return;
        }
        setEmailAccount(account);
        const preferences = await loadLocalePreferences();
        if (preferences) { setLanguage(preferences.language); setAppLanguage(preferences.language); setMeasurementSystem(preferences.measurementSystem); }
        await finishSignIn(account);
      }
    } catch {
      showAuthAlert('No se pudo guardar tu cuenta', 'Comprueba que haya espacio disponible en el teléfono e inténtalo de nuevo.');
    } finally {
      setFormBusy(false);
    }
  };

  const advanceOnboarding = useCallback(() => {
    if (onboardingStep === 0 && !intention) {
      showAuthAlert('Elige una intención', 'Selecciona qué te gustaría conseguir con Nutra.');
      return false;
    }
    if (onboardingStep === 1 && !dietaryPattern) {
      showAuthAlert('Elige tu tipo de dieta', 'Así podremos mostrarte recetas que encajen con tu alimentación.');
      return false;
    }
    if (onboardingStep === 2) {
      const parsedAge = Number(age);
      if (!Number.isInteger(parsedAge) || parsedAge < 13 || parsedAge > 100 || !biologicalSex) {
        showAuthAlert('Completa tus datos', 'Indica tu edad y elige una opción de sexo biológico.');
        return false;
      }
    }
    if (onboardingStep === 3) {
      const rawHeight = Number(heightCm.replace(',', '.'));
      const rawWeight = Number(weightKg.replace(',', '.'));
      const height = measurementSystem === 'imperial' ? rawHeight * 2.54 : rawHeight;
      const weight = measurementSystem === 'imperial' ? rawWeight / 2.2046226218 : rawWeight;
      if (!Number.isFinite(height) || height < 100 || height > 230 || !Number.isFinite(weight) || weight < 30 || weight > 300) {
        showAuthAlert('Revisa las medidas', measurementSystem === 'imperial' ? 'Usa pulgadas para la altura (39–91) y libras para el peso (66–661).' : 'Usa centímetros para la altura (100–230) y kilos para el peso (30–300).');
        return false;
      }
    }
    if (onboardingStep === 4 && !activityLevel) {
      showAuthAlert('Elige tu actividad', 'Así podemos estimar un punto de partida más cercano a tu rutina.');
      return false;
    }
    setOnboardingStep((current) => Math.min(current + 1, 5));
    return true;
  }, [onboardingStep, intention, dietaryPattern, age, biologicalSex, heightCm, weightKg, activityLevel, measurementSystem]);

  const goBackOnboarding = useCallback(() => {
    if (onboardingStep > 0) setOnboardingStep((current) => current - 1);
    else { setScreen('intro'); setSlide(introduction.length - 1); }
  }, [onboardingStep]);

  const goBackJourney = useCallback(() => {
    if (screen === 'onboarding') {
      goBackOnboarding();
      return true;
    } else if (screen === 'preferences') {
      setScreen(pendingEmailSignup ? 'signup' : 'welcome');
      return true;
    } else if (screen === 'intro') {
      if (slide > 0) setSlide((current) => current - 1);
      else setScreen('preferences');
      return true;
    } else if (screen === 'login' || screen === 'signup') {
      setScreen('welcome');
      return true;
    }
    return false;
  }, [screen, slide, pendingEmailSignup, goBackOnboarding]);

  const goForwardJourney = useCallback(() => {
    if (screen === 'intro') {
      if (slide < introduction.length - 1) setSlide((current) => current + 1);
      else { setOnboardingStep(0); setScreen('onboarding'); }
      return true;
    } else if (screen === 'onboarding' && onboardingStep < 5) {
      return advanceOnboarding();
    }
    return false;
  }, [screen, slide, onboardingStep, advanceOnboarding]);

  const journeyPanResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_event, gesture) => (screen === 'intro' || screen === 'onboarding') && Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.35,
    onPanResponderRelease: (_event, gesture) => {
      const direction = Math.abs(gesture.dx) > 12 ? Math.sign(gesture.dx) : Math.sign(gesture.vx);
      if (Math.abs(gesture.dx) > 55 || Math.abs(gesture.vx) > 0.55) {
        if (direction > 0) goBackJourney();
        else if (direction < 0) goForwardJourney();
      }
    },
  }), [goBackJourney, goForwardJourney, screen]);

  const finishOnboarding = async () => {
    if (!intention || !dietaryPattern || !biologicalSex || !activityLevel) return;
    setFormBusy(true);
    setAuthNotice('');
    try {
      const parsedAge = Number(age);
      const rawHeight = Number(heightCm.replace(',', '.'));
      const rawWeight = Number(weightKg.replace(',', '.'));
      const height = measurementSystem === 'imperial' ? rawHeight * 2.54 : rawHeight;
      const weight = measurementSystem === 'imperial' ? rawWeight / 2.2046226218 : rawWeight;
      const goals = parsedAge >= 18
        ? calculateDailyGoals(parsedAge, biologicalSex, height, weight, activityLevel, intention)
        : undefined;
      const personalization: PersonalizationData = {
        intention,
        age: parsedAge,
        biologicalSex,
        heightCm: height,
        weightKg: weight,
        activityLevel,
        dietaryPattern,
        language,
        measurementSystem,
        ...(goals ? { macroGoals: goals } : {}),
      };
      if (pendingEmailSignup) {
        if (isSupabaseConfigured) {
          const result = await startCloudEmailSignup(name, username, email, password, personalization);
          setEmailAccount(result.account);
          setPendingEmailSignup(false);
          if (result.requiresVerification) {
            setAuthNotice('Te enviamos un enlace. Ábrelo desde este dispositivo para confirmar el correo y activar tu cuenta.');
            setScreen('verifyEmail');
            return;
          }
          await finishSignIn(result.account);
          return;
        }
        const account = await createLocalEmailAccount(name, email, password, personalization);
        if (!account) {
          setScreen('signup');
          showAuthAlert('Ese correo ya tiene cuenta', 'Inicia sesión con ese correo o utiliza otro para crear una cuenta.');
          return;
        }
        setEmailAccount(account);
        setPendingEmailSignup(false);
        await finishSignIn(account);
      } else {
        await savePersonalizationData(personalization);
        if (pendingAppleAccountId) {
          await SecureStore.setItemAsync('nutra.auth.apple.account', pendingAppleAccountId);
          setPendingAppleAccountId(null);
        }
        await finishSignIn(emailAccount);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      const normalized = detail.toLowerCase();
      const reason = normalized.includes('email_address_not_authorized') || normalized.includes('email address not authorized')
        ? 'Supabase no puede enviar correos a esta dirección con el servicio de prueba. El proyecto necesita un servidor SMTP propio para enviar a otros usuarios.'
        : normalized.includes('redirect') && (normalized.includes('allow') || normalized.includes('not permitted'))
          ? 'Supabase está rechazando el retorno a Nutra. Añade https://nutrascn-afk.github.io/Nutra/ a la lista de URLs permitidas en Authentication > URL Configuration.'
          : normalized.includes('rate') || normalized.includes('429')
            ? 'Supabase ha limitado temporalmente el envío. Espera antes de volver a intentarlo o configura SMTP propio.'
            : `No se pudo completar el registro.${detail ? ` Detalle: ${detail}` : ' Inténtalo de nuevo.'}`;
      setAuthNotice(reason);
    } finally {
      setFormBusy(false);
    }
  };

  const requestPasswordRecovery = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setAuthNotice('Escribe primero el correo de tu cuenta.');
      return;
    }
    setFormBusy(true);
    setAuthNotice('');
    try {
      await sendPasswordRecoveryCode(email);
      setAuthNotice('Si el correo tiene una cuenta, recibirás un código numérico. Escríbelo aquí para continuar. Revisa también spam.');
      setScreen('verifyRecovery');
    } catch {
      setAuthNotice('No se pudo enviar el código. Inténtalo de nuevo más tarde.');
    } finally { setFormBusy(false); }
  };

  const saveRecoveredPassword = async () => {
    if (newPassword.length < 8) { setAuthNotice('La contraseña debe tener al menos 8 caracteres.'); return; }
    setFormBusy(true);
    setAuthNotice('');
    try {
      await updateCloudAccountPassword(newPassword);
      const account = await signInCloudEmailAccount(email, newPassword);
      setEmailAccount(account);
      await finishSignIn(account);
    } catch {
      setAuthNotice('No se pudo cambiar la contraseña. Solicita un nuevo código e inténtalo otra vez.');
    } finally { setFormBusy(false); }
  };

  const confirmRecoveryCode = async () => {
    const token = recoveryToken.replace(/\D/g, '').slice(0, 10);
    if (token.length < 6) { setAuthNotice('Escribe el código numérico que te enviamos por correo.'); return; }
    setFormBusy(true);
    setAuthNotice('');
    try {
      await verifyPasswordRecoveryCode(email, token);
      setScreen('resetPassword');
    } catch {
      setAuthNotice('El código no es válido o ha caducado. Solicita uno nuevo e inténtalo otra vez.');
    } finally { setFormBusy(false); }
  };

  const resendSignupLink = async () => {
    setFormBusy(true);
    setAuthNotice('');
    try { await resendCloudSignupEmail(email); setAuthNotice('Te enviamos otro enlace de confirmación. Ábrelo en este dispositivo.'); }
    catch { setAuthNotice('No se pudo reenviar el enlace. Espera un momento e inténtalo otra vez.'); }
    finally { setFormBusy(false); }
  };

  const parsedHeightValue = Number(heightCm.replace(',', '.'));
  const parsedWeightValue = Number(weightKg.replace(',', '.'));
  const parsedHeight = measurementSystem === 'imperial' ? parsedHeightValue * 2.54 : parsedHeightValue;
  const parsedWeight = measurementSystem === 'imperial' ? parsedWeightValue / 2.2046226218 : parsedWeightValue;
  const estimatedGoals = intention && biologicalSex && activityLevel && Number(age) >= 18 && parsedHeight && parsedWeight
    ? calculateDailyGoals(Number(age), biologicalSex, parsedHeight, parsedWeight, activityLevel, intention)
    : null;

  const continueToIntroduction = async () => {
    try {
      setSlide(0);
      setScreen('intro');
    } catch {
      showAuthAlert('No se pudieron guardar las preferencias', 'Inténtalo de nuevo para continuar.');
    }
  };

  if (checkingSession) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.green} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View {...journeyPanResponder.panHandlers} style={[styles.flex, { opacity: sceneMotion.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }), transform: [{ translateY: sceneMotion.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
        <ScrollView contentContainerStyle={[styles.container, screen === 'welcome' && styles.welcomeContainer]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    {Platform.OS === 'web' && <View style={styles.webTopSpacer} />}
          <View style={styles.brandHeader}>
            {screen === 'intro' || screen === 'onboarding' || screen === 'preferences' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => screen === 'onboarding' ? goBackOnboarding() : goBackJourney()} style={styles.topBackButton}><Text style={styles.onboardingBackText}>‹</Text></Pressable>
            ) : null}
            <Text style={[styles.wordmark, screen === 'welcome' && styles.welcomeWordmark, screen === 'signup' && styles.signupWordmark]}>nutra<Text style={styles.wordmarkDot}>.</Text></Text>
          </View>

          {screen === 'welcome' && (
            <View style={styles.welcomeContent}>
              <Text style={styles.welcomeOverline}>ALIMENTACIÓN, SIN RUIDO</Text>
              <Text style={styles.title}>Tu día,{'\n'}más claro.</Text>
              <Text style={styles.description}>Un espacio sencillo para conocer tus comidas, tus hábitos y tu propio ritmo.</Text>
              <View style={styles.actions}>
                <Button title="Crear una cuenta" onPress={() => setScreen('signup')} />
                <Pressable onPress={() => setScreen('login')}><Text style={styles.loginLink}>Ya tengo una cuenta <Text style={styles.link}>→</Text></Text></Pressable>
                <Text style={styles.separator}>o usa Apple</Text>
                <ProviderButton onPress={continueWithProvider} />
              </View>
              <Text style={styles.footnote}>Al continuar, aceptas los términos y la política de privacidad.</Text>
            </View>
          )}

          {screen === 'preferences' && (
            <View style={styles.formContent}>
              <Text style={styles.eyebrow}>NUTRA · PREFERENCIAS</Text>
              <Text style={styles.formTitle}>Idioma y unidades</Text>
              <Text style={styles.description}>El idioma y las medidas se pueden cambiar cuando quieras.</Text>
              <PreferenceDropdown label="Idioma" value={language} options={supportedLanguages} onChange={(value) => { const next = value as AppLanguage; setLanguage(next); setAppLanguage(next); }} />
              <PreferenceDropdown label="Sistema de medidas" value={measurementSystem} options={[{ value: 'metric', label: 'kg · cm', detail: 'Métrico' }, { value: 'imperial', label: 'lb · in', detail: 'Imperial' }]} onChange={(value) => setMeasurementSystem(value as MeasurementSystem)} />
              <View style={{ marginTop: 20 }}><Button title="Guardar y continuar" onPress={() => void continueToIntroduction()} /></View>
            </View>
          )}

          {(screen === 'login' || screen === 'signup') && (
            <View style={styles.formContent}>
              <Text style={styles.eyebrow}>{screen === 'login' ? 'QUÉ BUENO VERTE' : 'EMPIEZA HOY'}</Text>
              <Text style={styles.formTitle}>{screen === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</Text>
              <Text style={styles.description}>{screen === 'login' ? 'Entra para continuar con tu día.' : 'Crea tu perfil de Nutra en unos pasos.'}</Text>
              {screen === 'signup' && <><Input label="NOMBRE PERSONAL" value={name} onChangeText={setName} placeholder="Tu nombre" /><Input label="NOMBRE DE USUARIO" value={username} onChangeText={(value) => setUsername(value.replace(/^@/, "").replace(/\s/g, "").toLowerCase())} placeholder="tu_usuario" /><Text style={styles.description}>Tu nombre de usuario será único y servirá para que otras personas te encuentren.</Text></>}
              <Input label="CORREO ELECTRÓNICO" value={email} onChangeText={setEmail} placeholder="nombre@correo.com" keyboardType="email-address" />
              <Input label="CONTRASEÑA" value={password} onChangeText={setPassword} placeholder="Mínimo 6 caracteres" secureTextEntry />
              <Button title={formBusy ? 'Guardando…' : screen === 'login' ? 'Entrar' : 'Continuar'} onPress={() => void submitForm()} />
              {screen === 'login' && isSupabaseConfigured && <Pressable onPress={() => { setAuthNotice(''); setScreen('forgotPassword'); }}><Text style={styles.switchText}><Text style={styles.link}>¿Olvidaste tu contraseña?</Text></Text></Pressable>}
              <Text style={styles.separator}>o usa Apple</Text>
              <ProviderButton onPress={continueWithProvider} />
              <Pressable onPress={() => setScreen(screen === 'login' ? 'signup' : 'login')}>
                <Text style={styles.switchText}>
                  {screen === 'login' ? '¿No tienes cuenta? ' : '¿Ya tienes cuenta? '}
                  <Text style={styles.link}>{screen === 'login' ? 'Crear una cuenta' : 'Iniciar sesión'}</Text>
                </Text>
              </Pressable>
              <Pressable onPress={() => setScreen('welcome')}><Text style={styles.back}>← Volver</Text></Pressable>
              <Text style={styles.prototypeNote}>{isSupabaseConfigured ? 'Tu cuenta se verifica por correo y tus datos personales se sincronizan de forma privada.' : 'La cuenta y los datos se guardan solo en este teléfono hasta conectar el servicio seguro de cuentas.'}</Text>
            </View>
          )}

          {screen === 'verifyEmail' && <View style={styles.formContent}>
            <Text style={styles.eyebrow}>UN PASO MÁS</Text><Text style={styles.formTitle}>Confirma tu correo</Text><Text style={styles.description}>Abre el enlace que enviamos a {email} desde este dispositivo. Tu cuenta se activará al volver a Nutra.</Text>
            <Text style={styles.spamHint}>¿No lo encuentras? Revisa la carpeta de spam o correo no deseado.</Text>
            {showResumePassword && <Input label="CONTRASEÑA DE TU CUENTA" value={resumePassword} onChangeText={setResumePassword} placeholder="La contraseña que elegiste" secureTextEntry />}
            {!!authNotice && <Text style={styles.authNotice}>{authNotice}</Text>}
            <Button title={formBusy ? 'Comprobando…' : 'Ya confirmé mi correo'} onPress={() => void tryResumeConfirmedSignup()} />
            <Pressable disabled={formBusy} onPress={() => void resendSignupLink()}><Text style={styles.switchText}><Text style={styles.link}>Reenviar enlace</Text></Text></Pressable>
            <Pressable onPress={() => setScreen('signup')}><Text style={styles.back}>← Volver al registro</Text></Pressable>
          </View>}

          {screen === 'forgotPassword' && <View style={styles.formContent}>
            <Text style={styles.eyebrow}>RECUPERA TU ACCESO</Text><Text style={styles.formTitle}>Restablecer contraseña</Text><Text style={styles.description}>Te enviaremos un enlace para verificar tu correo.</Text>
            <Input label="CORREO ELECTRÓNICO" value={email} onChangeText={setEmail} placeholder="nombre@correo.com" keyboardType="email-address" />
            {!!authNotice && <Text style={styles.authNotice}>{authNotice}</Text>}
            <Button title={formBusy ? 'Enviando…' : 'Enviar enlace'} onPress={() => void requestPasswordRecovery()} />
            <Pressable onPress={() => setScreen('login')}><Text style={styles.back}>← Volver al inicio de sesión</Text></Pressable>
          </View>}

          {screen === 'verifyRecovery' && <View style={styles.formContent}>
            <Text style={styles.eyebrow}>VERIFICACIÓN SEGURA</Text><Text style={styles.formTitle}>Revisa tu correo</Text><Text style={styles.description}>Escribe el código que enviamos a {email}. No necesitas abrir un enlace ni salir de Nutra.</Text>
            <Input label="CÓDIGO DE RECUPERACIÓN" value={recoveryToken} onChangeText={(value) => setRecoveryToken(value.replace(/\D/g, '').slice(0, 10))} placeholder="Código del correo" keyboardType="numeric" />
            {!!authNotice && <Text style={styles.authNotice}>{authNotice}</Text>}
            <Button title={formBusy ? 'Comprobando…' : 'Verificar código'} onPress={() => void confirmRecoveryCode()} />
            <Pressable onPress={() => { setAuthNotice(''); setScreen('forgotPassword'); }}><Text style={styles.back}>← Volver</Text></Pressable>
          </View>}

          {screen === 'resetPassword' && <View style={styles.formContent}>
            <Text style={styles.eyebrow}>ÚLTIMO PASO</Text><Text style={styles.formTitle}>Crea una contraseña nueva</Text><Text style={styles.description}>Usa al menos 8 caracteres.</Text>
            <Input label="NUEVA CONTRASEÑA" value={newPassword} onChangeText={setNewPassword} placeholder="Mínimo 8 caracteres" secureTextEntry />
            {!!authNotice && <Text style={styles.authNotice}>{authNotice}</Text>}
            <Button title={formBusy ? 'Guardando…' : 'Guardar contraseña'} onPress={() => void saveRecoveredPassword()} />
          </View>}

          {screen === 'intro' && (
            <View style={styles.introContent}>
              <JourneyProgress step={slide} />
              <FeatureArtwork slide={slide} motion={artworkMotion} />
              <Text style={styles.eyebrow}>{introduction[slide].kicker}</Text>
              {slide === 3
                ? <Text style={styles.introTitle}>Carbohidratos y pauta de <Text style={styles.insulinTitleAccent}>INSULINA</Text>.</Text>
                : <Text style={styles.introTitle}>{introduction[slide].title}</Text>}
              <Text style={styles.description}>{introduction[slide].body}</Text>
              <Button
                title={slide === introduction.length - 1 ? 'Personalizar mi plan' : 'Continuar'}
                onPress={() => slide === introduction.length - 1 ? (setOnboardingStep(0), setScreen('onboarding')) : setSlide(slide + 1)}
              />
              <Pressable onPress={() => { setOnboardingStep(0); setScreen('onboarding'); }}><Text style={styles.skip}>Ir a mi perfil inicial</Text></Pressable>
            </View>
          )}

          {screen === 'onboarding' && (
            <View style={styles.onboardingContent}>
              <JourneyProgress step={introduction.length + onboardingStep} />

              {onboardingStep === 0 && <>
                <Text style={styles.eyebrow}>EMPECEMOS POR LO QUE TE MUEVE</Text>
                <Text style={styles.onboardingTitle}>¿Qué te gustaría conseguir?</Text>
                <Text style={styles.onboardingDescription}>Tu intención nos ayuda a preparar una referencia inicial con sentido para ti.</Text>
                {intentionOptions.map((option) => <ChoiceCard key={option.value} icon={option.icon} title={option.label} detail={option.detail} selected={intention === option.value} onPress={() => setIntention(option.value)} />)}
              </>}

              {onboardingStep === 1 && <>
                <Text style={styles.eyebrow}>TU FORMA DE ALIMENTARTE</Text>
                <Text style={styles.onboardingTitle}>¿Qué tipo de dieta sigues?</Text>
                <Text style={styles.onboardingDescription}>Usaremos esta preferencia para filtrar las recetas. Puedes cambiarla después en Perfil.</Text>
                {dietaryPatterns.map((pattern) => <ChoiceCard key={pattern.value} icon={pattern.value === 'vegan' ? '◌' : pattern.value === 'carnivore' ? '◇' : pattern.value === 'pescatarian' ? '≈' : pattern.value === 'omnivore' ? '✦' : '◒'} title={pattern.label} detail={pattern.detail} selected={dietaryPattern === pattern.value} onPress={() => setDietaryPattern(pattern.value)} />)}
              </>}

              {onboardingStep === 2 && <>
                <Text style={styles.eyebrow}>UN POCO SOBRE TI</Text>
                <Text style={styles.onboardingTitle}>¿Cuál es tu edad?</Text>
                <Text style={styles.onboardingDescription}>La edad y el sexo biológico influyen en la estimación inicial. Tus respuestas se guardan en este teléfono.</Text>
                <Input label="EDAD" value={age} onChangeText={setAge} placeholder="Años" keyboardType="numeric" />
                <Text style={styles.choiceHeading}>SEXO BIOLÓGICO</Text>
                <ChoiceCard icon="♀" title="Mujer" detail="Usa el coeficiente femenino de la fórmula" selected={biologicalSex === 'female'} onPress={() => setBiologicalSex('female')} />
                <ChoiceCard icon="♂" title="Hombre" detail="Usa el coeficiente masculino de la fórmula" selected={biologicalSex === 'male'} onPress={() => setBiologicalSex('male')} />
                <ChoiceCard icon="· · ·" title="Prefiero no decirlo" detail="Usa una estimación intermedia aproximada" selected={biologicalSex === 'unspecified'} onPress={() => setBiologicalSex('unspecified')} />
              </>}

              {onboardingStep === 3 && <>
                <Text style={styles.eyebrow}>TU PUNTO DE PARTIDA</Text>
                <Text style={styles.onboardingTitle}>¿Cuáles son tus medidas?</Text>
                <Text style={styles.onboardingDescription}>Son referencias para estimar tus necesidades. Podrás modificarlas después.</Text>
                <View style={styles.measureRow}>
                  <View style={styles.measureField}><Input label="ALTURA" value={heightCm} onChangeText={setHeightCm} placeholder={measurementSystem === 'imperial' ? 'in' : 'cm'} keyboardType="decimal-pad" /></View>
                  <View style={styles.measureField}><Input label="PESO" value={weightKg} onChangeText={setWeightKg} placeholder={measurementSystem === 'imperial' ? 'lb' : 'kg'} keyboardType="decimal-pad" /></View>
                </View>
                <View style={styles.measurePreview}><Text style={styles.measurePreviewMark}>✳</Text><Text style={styles.measurePreviewText}>Nutra no juzga tu punto de partida. Solo lo usa para personalizar los números iniciales.</Text></View>
              </>}

              {onboardingStep === 4 && <>
                <Text style={styles.eyebrow}>TU RUTINA REAL</Text>
                <Text style={styles.onboardingTitle}>¿Cómo es tu actividad?</Text>
                <Text style={styles.onboardingDescription}>Piensa en un día habitual, incluyendo el movimiento fuera del entrenamiento.</Text>
                <ChoiceCard icon="○" title="Poco movimiento" detail="Trabajo sentado y casi no entreno" selected={activityLevel === 'sedentary'} onPress={() => setActivityLevel('sedentary')} />
                <ChoiceCard icon="◔" title="Ligera" detail="Camino algo o entreno 1–3 días por semana" selected={activityLevel === 'light'} onPress={() => setActivityLevel('light')} />
                <ChoiceCard icon="◑" title="Moderada" detail="Entreno 3–5 días por semana" selected={activityLevel === 'moderate'} onPress={() => setActivityLevel('moderate')} />
                <ChoiceCard icon="●" title="Alta" detail="Entreno casi a diario o tengo un trabajo activo" selected={activityLevel === 'high'} onPress={() => setActivityLevel('high')} />
              </>}

              {onboardingStep === 5 && <>
                <Text style={styles.eyebrow}>LISTO PARA EMPEZAR</Text>
                <Text style={styles.onboardingTitle}>Tu referencia inicial.</Text>
                {estimatedGoals ? <>
                  <View style={styles.goalHero}><Text style={styles.goalHeroLabel}>OBJETIVO DIARIO ORIENTATIVO</Text><Text style={styles.goalCalories}>{estimatedGoals.calories.toLocaleString('es-MX')}<Text style={styles.goalKcal}> kcal</Text></Text><Text style={styles.goalHeroHint}>Un punto de partida. No una regla.</Text></View>
                  <View style={styles.goalMacroGrid}>
                    <View style={styles.goalMacroCard}><Text style={styles.goalMacroValue}>{estimatedGoals.protein} g</Text><Text style={styles.goalMacroLabel}>PROTEÍNA</Text></View>
                    <View style={styles.goalMacroCard}><Text style={styles.goalMacroValue}>{estimatedGoals.carbs} g</Text><Text style={styles.goalMacroLabel}>CARBOHIDRATOS</Text></View>
                    <View style={styles.goalMacroCard}><Text style={styles.goalMacroValue}>{estimatedGoals.fat} g</Text><Text style={styles.goalMacroLabel}>GRASAS</Text></View>
                  </View>
                  <Text style={styles.goalFinePrint}>Estimación orientativa para adultos, calculada con tus medidas y actividad. Puedes cambiarla en Perfil. No sustituye la orientación profesional; consulta a un especialista si estás embarazada, en lactancia o tienes una condición médica.</Text>
                </> : <View style={styles.adultNotice}><Text style={styles.adultNoticeIcon}>✳</Text><Text style={styles.adultNoticeTitle}>Sin objetivos automáticos</Text><Text style={styles.adultNoticeText}>Las estimaciones de calorías de Nutra son solo para adultos. Puedes seguir usando la app y hablar de tus objetivos con un adulto de confianza o un profesional de salud.</Text></View>}
                <Text style={styles.goalFinePrint}>Tu información de personalización se guarda en este teléfono. Esta cuenta local no sincroniza datos entre dispositivos.</Text>
              </>}

              <View style={styles.onboardingFooter}>
                {onboardingStep === 5 && authNotice ? <Text style={styles.authError}>{authNotice}</Text> : null}
                <Button title={formBusy ? 'Guardando…' : onboardingStep === 5 ? 'Guardar y entrar a Nutra' : 'Continuar'} onPress={() => onboardingStep === 5 ? void finishOnboarding() : advanceOnboarding()} />
                {onboardingStep === 5 && <Pressable onPress={goBackOnboarding}><Text style={styles.skip}>Revisar mis respuestas</Text></Pressable>}
              </View>
            </View>
          )}
        </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  container: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 8, paddingBottom: 28 },
  webTopSpacer: { height: 72, backgroundColor: colors.background },
  brandHeader: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  topBackButton: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#161713', borderWidth: 1, borderColor: colors.border },
  wordmark: { color: colors.text, fontSize: 21, fontWeight: '700', letterSpacing: -1.1 },
  wordmarkDot: { color: colors.green },
  welcomeWordmark: { transform: [{ translateY: -72 }] },
  signupWordmark: { transform: [{ translateY: -40 }] },
  welcomeContainer: { paddingTop: 68 },
  welcomeContent: { flexGrow: 1, justifyContent: 'center', paddingTop: 48, paddingBottom: 16 },

  welcomeOverline: { color: colors.green, fontSize: 10, fontWeight: '700', letterSpacing: 2.2, marginBottom: 22 },
  title: { color: colors.text, fontSize: 48, lineHeight: 52, fontWeight: '700', letterSpacing: -2.5, textAlign: 'left', marginBottom: 16 },
  description: { color: colors.muted, fontSize: 15, lineHeight: 23, textAlign: 'left', marginBottom: 28, paddingHorizontal: 0 },
  actions: { width: '100%', marginTop: 20 },
  button: { minHeight: 56, borderRadius: 14, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, marginBottom: 12 },
  buttonSecondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  buttonText: { color: '#171813', fontSize: 15, fontWeight: '700' },
  buttonSecondaryText: { color: colors.text },
  pressed: { opacity: 0.7 },
  loginLink: { color: colors.text, fontSize: 14, textAlign: 'center', paddingVertical: 12 },
  separator: { color: '#696C62', fontSize: 11, textAlign: 'center', marginTop: 12, marginBottom: 12 },
  providerButton: { minHeight: 54, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 11, backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border, marginBottom: 9, paddingHorizontal: 14 },
  appleMark: { color: colors.text, fontSize: 19, lineHeight: 23, fontWeight: '600' },
  providerText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  footnote: { color: '#696C62', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 16 },
  formContent: { flexGrow: 1, justifyContent: 'center', paddingTop: 42 },
  formTitle: { color: colors.text, fontSize: 36, lineHeight: 42, fontWeight: '700', letterSpacing: -1.5, textAlign: 'left', marginBottom: 10 },
  field: { marginBottom: 18 },
  fieldLabel: { color: '#A9ACA1', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 8 },
  input: { width: '100%', backgroundColor: '#151612', color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 15, paddingVertical: 16, fontSize: 16 },
  switchText: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 18 },
  link: { color: colors.green, fontWeight: '700' },
  back: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 20 },
  authNotice: { color: '#DFFF70', fontSize: 11, lineHeight: 17, marginVertical: 10 },
  authError: { color: '#FF9B8F', fontSize: 12, lineHeight: 18, marginBottom: 14 },
  spamHint: { color: '#92958A', fontSize: 12, lineHeight: 18, marginTop: -6, marginBottom: 18 },
  prototypeNote: { color: '#696C62', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 18 },
  introContent: { flexGrow: 1, alignItems: 'stretch', paddingTop: 35, paddingBottom: 8 },
  
  introCounter: { color: '#888B80', fontSize: 10, letterSpacing: 1.2, fontWeight: '700' },
  journeyProgress: { width: '100%', marginBottom: 30 },
  journeyProgressLabels: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  journeyTrack: { width: '100%', height: 2, borderRadius: 2, backgroundColor: '#292B25', overflow: 'hidden' },
  journeySegmentFill: { height: 2, borderRadius: 2, backgroundColor: colors.green },
  progressDot: { color: colors.green },
  artStage: { width: '100%', height: 270, alignItems: 'stretch', justifyContent: 'center', marginBottom: 34 },
  artMainCard: { width: '100%', minHeight: 224, justifyContent: 'center', borderRadius: 24, backgroundColor: '#141510', borderWidth: 1, borderColor: '#25271F', paddingHorizontal: 24, paddingVertical: 25 },
  insulinArtworkHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 }, insulinArtworkMark: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#22251A', borderWidth: 1, borderColor: '#424832' }, insulinArtworkMarkText: { color: colors.green, fontSize: 25, lineHeight: 28, fontWeight: '500' }, insulinArtworkHeading: { flex: 1 }, insulinArtworkEyebrow: { color: '#85887D', fontSize: 8, fontWeight: '700', letterSpacing: 1 }, insulinArtworkTitle: { color: colors.green, fontSize: 16, fontWeight: '800', letterSpacing: 1.5, marginTop: 3 }, insulinOptionalBadge: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: '#20221B', borderWidth: 1, borderColor: '#3B3E31' }, insulinOptionalText: { color: '#B8BAAF', fontSize: 7, fontWeight: '800', letterSpacing: 0.6 }, insulinArtworkDivider: { height: 1, backgroundColor: '#30322A', marginVertical: 16 }, insulinArtworkContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, insulinCarbPanel: { flex: 1 }, insulinCarbLabel: { color: '#92958A', fontSize: 8, fontWeight: '700', letterSpacing: 1 }, insulinCarbValue: { color: colors.text, fontSize: 45, lineHeight: 52, fontWeight: '600', letterSpacing: -2, marginTop: 4 }, insulinCarbUnit: { color: colors.green, fontSize: 18, letterSpacing: 0 }, insulinCarbMeal: { color: '#85887D', fontSize: 10, marginTop: 3 }, insulinPenStage: { width: 90, height: 96, alignItems: 'center', justifyContent: 'center' }, insulinPen: { width: 22, height: 75, alignItems: 'center', transform: [{ rotate: '34deg' }] }, insulinPenButton: { width: 10, height: 9, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: '#B8BAAF' }, insulinPenBody: { width: 18, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DFFF70', borderRadius: 6, borderWidth: 1, borderColor: '#EFFFAE' }, insulinPenWindow: { width: 8, height: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: '#303326', borderRadius: 3 }, insulinPenDoseMark: { width: 2, height: 15, backgroundColor: '#92958A' }, insulinPenGrip: { width: 18, height: 12, backgroundColor: '#62655B', borderBottomLeftRadius: 4, borderBottomRightRadius: 4 }, insulinPenNeedle: { width: 2, height: 10, backgroundColor: '#B8BAAF' }, insulinPlanBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, marginTop: 13, backgroundColor: '#20221B' }, insulinPlanBadgeText: { color: '#C7D49A', fontSize: 7, fontWeight: '700', letterSpacing: 0.7 }, insulinTitleAccent: { color: colors.green, fontWeight: '800' },
  artTinyLabel: { color: '#92958A', fontSize: 10, fontWeight: '700', letterSpacing: 1.5 },
  artFoodHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  artFoodTime: { color: '#8D9085', fontSize: 10 },
  foodPlate: { width: 142, height: 142, borderRadius: 71, backgroundColor: '#D8D6CB', borderWidth: 4, borderColor: '#3A3B34', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginVertical: 12 },
  foodBase: { width: 124, height: 124, borderRadius: 62, backgroundColor: '#B99E6A' },
  foodGreens: { position: 'absolute', left: 24, top: 39, width: 54, height: 39, borderRadius: 22, backgroundColor: '#718657', transform: [{ rotate: '-24deg' }] },
  foodGrains: { position: 'absolute', right: 18, top: 27, width: 45, height: 60, borderRadius: 22, backgroundColor: '#E4CE93', transform: [{ rotate: '21deg' }] },
  foodTomatoOne: { position: 'absolute', left: 29, bottom: 23, width: 26, height: 26, borderRadius: 13, backgroundColor: '#C66C4E' },
  foodTomatoTwo: { position: 'absolute', left: 50, bottom: 20, width: 25, height: 25, borderRadius: 13, backgroundColor: '#D47B56' },
  foodAvocado: { position: 'absolute', right: 20, bottom: 22, width: 43, height: 43, borderRadius: 23, backgroundColor: '#78925B', alignItems: 'center', justifyContent: 'center' },
  foodAvocadoSeed: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#C6A96F' },
  foodHerbOne: { position: 'absolute', left: 64, top: 28, width: 7, height: 7, borderRadius: 4, backgroundColor: '#D6E5A0' },
  foodHerbTwo: { position: 'absolute', left: 77, top: 42, width: 6, height: 6, borderRadius: 3, backgroundColor: '#D6E5A0' },
  foodHerbThree: { position: 'absolute', left: 40, top: 55, width: 5, height: 5, borderRadius: 3, backgroundColor: '#D6E5A0' },
  artFoodFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  foodAddMark: { width: 29, height: 29, borderRadius: 15, borderWidth: 1, borderColor: '#45483A', alignItems: 'center', justifyContent: 'center' },
  foodAddText: { color: colors.green, fontSize: 17, lineHeight: 20 },
  artNumberLine: { flexDirection: 'row', alignItems: 'baseline', marginTop: 24 },
  artCalories: { color: colors.green, fontSize: 76, lineHeight: 82, fontWeight: '600', letterSpacing: -4 },
  artKcal: { color: colors.muted, fontSize: 14, marginLeft: 9 },
  artMealTitle: { color: colors.text, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.4, marginTop: 7 },
  artMealSub: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  artRule: { width: '100%', height: 1, backgroundColor: '#30322A', marginVertical: 20 },
  artMiniMacros: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  artMacroGreen: { color: '#D4E89C', fontSize: 8, fontWeight: '700', letterSpacing: 0.4 },
  artMacroOrange: { color: '#D6B08B', fontSize: 8, fontWeight: '700', letterSpacing: 0.4 },
  artMacroLavender: { color: '#B9B5CF', fontSize: 8, fontWeight: '700', letterSpacing: 0.4 },
  progressNumberRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 28 },
  progressNumber: { color: colors.text, fontSize: 47, lineHeight: 54, fontWeight: '600', letterSpacing: -2 },
  progressGoal: { color: colors.muted, fontSize: 13, marginLeft: 7 },
  progressTrack: { width: '100%', height: 4, backgroundColor: '#30322A', borderRadius: 3, marginTop: 13, overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: colors.green, borderRadius: 3 },
  artChart: { height: 55, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 5, marginTop: 25 },
  chartBar: { width: 20, borderRadius: 10, backgroundColor: '#37392F' },
  chartBarToday: { backgroundColor: colors.green },
  chartDays: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8, marginTop: 8 },
  chartDay: { color: '#73766C', fontSize: 9 },
  chartDayActive: { color: colors.green, fontSize: 9, fontWeight: '700' },
  graphTitle: { color: colors.text, fontSize: 18, fontWeight: '600', letterSpacing: -0.4, marginTop: 12 },
  chartBlock: { marginTop: 11 },
  graphAxisTitle: { color: '#85887D', fontSize: 8, fontWeight: '700', letterSpacing: 0.8, marginBottom: 6 },
  chartFrame: { width: '100%', flexDirection: 'row', alignItems: 'stretch' },
  chartYAxis: { width: 27, height: 104, justifyContent: 'space-between', alignItems: 'flex-start' },
  chartAxisValue: { color: '#85887D', fontSize: 8, lineHeight: 10 },
  comparisonChart: { flex: 1, height: 104, position: 'relative', overflow: 'hidden' },
  chartGridLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#2A2C25' },
  chartLine: { position: 'absolute', height: 2.5, borderRadius: 2 },
  chartPoint: { position: 'absolute', width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: colors.background },
  chartAxisLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginLeft: 27 },
  graphLegend: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 12 },
  graphLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendNutra: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.green },
  legendOther: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#62645C' },
  legendText: { color: '#B0B2A8', fontSize: 10 },
  graphDisclaimer: { color: '#777A70', fontSize: 8, lineHeight: 11, marginTop: 9 },
  dayPlanTitle: { color: colors.text, fontSize: 19, lineHeight: 25, fontWeight: '600', marginTop: 13, marginBottom: 13 },
  dayPlanList: { marginTop: 3 },
  dayPlanRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center' },
  dayPlanTime: { width: 48, height: 42, justifyContent: 'center' },
  dayPlanTimeText: { color: '#92958A', fontSize: 8, fontWeight: '600' },
  dayPlanDot: { position: 'absolute', right: 3, top: 15, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.green },
  dayPlanDotLast: { position: 'absolute', right: 3, top: 15, width: 7, height: 7, borderRadius: 4, backgroundColor: '#6E725F' },
  dayPlanConnector: { position: 'absolute', right: 6, top: 22, bottom: -13, width: 1, backgroundColor: '#414338' },
  dayPlanCopy: { flex: 1, marginLeft: 9 },
  dayPlanName: { color: colors.text, fontSize: 11, fontWeight: '600' },
  dayPlanHint: { color: '#85887D', fontSize: 8, marginTop: 3 },
  planFootnote: { color: '#777A70', fontSize: 9, marginTop: 12 },
  introTitle: { color: colors.text, fontSize: 35, lineHeight: 40, fontWeight: '600', letterSpacing: -1.4, textAlign: 'left', marginBottom: 12, paddingHorizontal: 0 },
  eyebrow: { color: colors.green, fontSize: 10, fontWeight: '700', letterSpacing: 1.7, textAlign: 'left', marginBottom: 13 },
  onboardingContent: { flexGrow: 1, paddingTop: 0, paddingBottom: 20 },
  
  onboardingBackText: { color: colors.text, fontSize: 25, lineHeight: 28, marginTop: -3 },
  onboardingTitle: { color: colors.text, fontSize: 34, lineHeight: 40, fontWeight: '600', letterSpacing: -1.4, marginBottom: 10 },
  onboardingDescription: { color: colors.muted, fontSize: 14, lineHeight: 21, marginBottom: 24 },
  choiceCard: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 14, backgroundColor: '#12130F', borderWidth: 1, borderColor: '#272922', borderRadius: 16, marginBottom: 10 },
  choiceCardSelected: { backgroundColor: '#191C12', borderColor: '#656D43' },
  choiceIconText: { color: '#777A70', width: 27, fontSize: 17, fontWeight: '500', textAlign: 'center' },
  choiceIconSelected: { color: colors.green },
  choiceCopy: { flex: 1, paddingVertical: 12 },
  choiceTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  choiceDetail: { color: '#898C81', fontSize: 11, lineHeight: 16, marginTop: 4 },
  choiceRadio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: '#51544A', alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 },
  choiceRadioSelected: { borderColor: colors.green },
  choiceRadioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green },
  choiceHeading: { color: '#A9ACA1', fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginTop: 10, marginBottom: 12 },
  measureRow: { width: '100%', minWidth: 0, flexDirection: 'row', gap: 14 },
  measureField: { flex: 1, minWidth: 0 },
  measurePreview: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: 14, backgroundColor: '#141510', borderWidth: 1, borderColor: '#25271F', marginTop: 7 },
  measurePreviewMark: { color: colors.green, fontSize: 17 },
  measurePreviewText: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 17 },
  onboardingFooter: { marginTop: 28 },
  goalHero: { alignItems: 'flex-start', paddingVertical: 24, paddingHorizontal: 22, borderRadius: 18, backgroundColor: '#151710', borderWidth: 1, borderColor: '#34382A', marginTop: 10 },
  goalHeroLabel: { color: '#A8AC96', fontSize: 9, letterSpacing: 1.4, fontWeight: '700' },
  goalCalories: { color: colors.green, fontSize: 50, lineHeight: 59, fontWeight: '600', letterSpacing: -2, marginTop: 10 },
  goalKcal: { color: '#C8D88A', fontSize: 15, fontWeight: '500', letterSpacing: 0 },
  goalHeroHint: { color: colors.muted, fontSize: 12, marginTop: 4 },
  goalMacroGrid: { flexDirection: 'row', gap: 10, marginTop: 12 },
  goalMacroCard: { flex: 1, minHeight: 74, alignItems: 'flex-start', justifyContent: 'center', backgroundColor: 'transparent', borderBottomWidth: 1, borderColor: colors.border, borderRadius: 0, paddingHorizontal: 7 },
  goalMacroValue: { color: colors.text, fontSize: 17, fontWeight: '600' },
  goalMacroLabel: { color: '#898C81', fontSize: 8, fontWeight: '700', letterSpacing: 0.7, marginTop: 6 },
  goalFinePrint: { color: '#85877D', fontSize: 10, lineHeight: 16, marginTop: 18, textAlign: 'left' },
  adultNotice: { alignItems: 'flex-start', padding: 18, borderRadius: 16, backgroundColor: '#151612', borderWidth: 1, borderColor: colors.border, marginTop: 12 },
  adultNoticeIcon: { color: colors.green, fontSize: 22, marginBottom: 8 },
  adultNoticeTitle: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  adultNoticeText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'left' },
  skip: { color: colors.muted, fontSize: 13, fontWeight: '500', paddingVertical: 14, textAlign: 'center' },
});
