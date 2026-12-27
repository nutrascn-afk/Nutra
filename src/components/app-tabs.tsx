import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { Colors } from '@/constants/theme';
import { useAppLanguage } from './locale';

function AnimatedTabItem({ route, index, state, descriptors, navigation }: any) {
  const focused = state.routes[state.index]?.key === route.key;
  const scale = useRef(new Animated.Value(focused ? 1.12 : 1)).current;
  const options = descriptors[route.key].options;
  const label = typeof options.tabBarLabel === 'string'
    ? options.tabBarLabel
    : options.title ?? route.name;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: focused ? 1.12 : 1,
      speed: 22,
      bounciness: 7,
      useNativeDriver: true,
    }).start();
  }, [focused, scale]);

  const color = focused ? '#B7F36B' : '#A1A1AA';
  const icon = options.tabBarIcon?.({ focused, color, size: focused ? 22 : 20 });

  return (
    <Pressable
      key={route.key}
      accessibilityRole="button"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={options.tabBarAccessibilityLabel ?? String(label)}
      onPress={() => {
        const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
      }}
      onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
      style={{ flex: 1, minWidth: 0, alignItems: 'stretch', justifyContent: 'center', paddingTop: 5, paddingBottom: 4 }}
    >
      <Animated.View style={{ width: '100%', alignItems: 'center', justifyContent: 'center', gap: 2, transform: [{ scale }] }}>
        <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
          {icon}
        </View>
        <Text numberOfLines={1} style={{ width: '100%', color, fontSize: 10, lineHeight: 13, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function AnimatedTabBar(props: any) {
  const activeRoute = props.state.routes[props.state.index];
  // Full-screen routes never display the bottom navigation.
  if (activeRoute && (activeRoute.name === 'friends' || activeRoute.name === 'explore')) return null;

  // Render exactly these four tabs. Internal routes are not rendered as
  // invisible buttons and therefore cannot reserve any horizontal space.
  const tabOrder = ['index', 'social', 'analysis', 'profile'];
  const visibleRoutes = tabOrder
    .map((name) => props.state.routes.find((route: any) => route.name === name))
    .filter(Boolean);

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 8, alignItems: 'center', backgroundColor: 'transparent' }}>
      <View style={{ flexDirection: 'row', alignItems: 'stretch', width: '92%', maxWidth: 340, height: 66, paddingHorizontal: 0, paddingTop: 4, paddingBottom: 4, backgroundColor: 'rgba(23,25,27,0.98)', borderRadius: 33, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', elevation: 12, shadowColor: '#000000', shadowOpacity: 0.32, shadowRadius: 16, shadowOffset: { width: 0, height: 5 } }}>
        {visibleRoutes.map((route: any, index: number) => (
          <AnimatedTabItem key={route.key} route={route} index={index} state={props.state} descriptors={props.descriptors} navigation={props.navigation} />
        ))}
      </View>
    </View>
  );
}

export default function AppTabs() {
  const language = useAppLanguage();
  const colors = Colors.dark;
  const labels = {
    today: { es: 'Hoy', en: 'Today', fr: 'Aujourd’hui', de: 'Heute', it: 'Oggi', pt: 'Hoje' },
    progress: { es: 'Progreso', en: 'Progress', fr: 'Progrès', de: 'Fortschritt', it: 'Progressi', pt: 'Progresso' },
    analysis: { es: 'Análisis', en: 'Analysis', fr: 'Analyse', de: 'Analyse', it: 'Analisi', pt: 'Análise' },
    profile: { es: 'Perfil', en: 'Profile', fr: 'Profil', de: 'Profil', it: 'Profilo', pt: 'Perfil' },
  };

  // NativeTabs no gestiona de forma fiable la selección de rutas en web.
  // En web usamos una barra propia con una pequeña animación al cambiar de pestaña.
  if (Platform.OS === 'web') {
    return (
      <Tabs
        tabBar={(props) => <AnimatedTabBar {...props} />}
        screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }}
      >
        <Tabs.Screen name="index" options={{ title: labels.today[language], tabBarIcon: ({ color, size }) => <Text style={{ color, fontSize: size }}>⌂</Text> }} />
        <Tabs.Screen name="social" options={{ title: language === 'de' ? 'Community' : 'Social', tabBarIcon: ({ color }) => <View style={{ width: 24, height: 24, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 2 }}><View style={{ alignItems: 'center', width: 11 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} /><View style={{ width: 11, height: 8, marginTop: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: color }} /></View><View style={{ alignItems: 'center', width: 11, marginTop: 3 }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} /><View style={{ width: 10, height: 7, marginTop: 2, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: color }} /></View></View> }} />
        <Tabs.Screen name="analysis" options={{ title: labels.progress[language], tabBarIcon: () => <Text style={{ fontSize: 22 }}>🔥</Text> }} />
        <Tabs.Screen name="explore" options={{ tabBarButton: () => null }} />
        <Tabs.Screen name="friends" options={{ tabBarButton: () => null }} />
        <Tabs.Screen name="profile" options={{ title: labels.profile[language], tabBarIcon: ({ color, size }) => <Text style={{ color, fontSize: size }}>◉</Text> }} />
      </Tabs>
    );
  }

  return (
    <NativeTabs
      blurEffect="systemMaterialDark"
      indicatorColor={colors.backgroundElement}
      iconColor="#8D9085"
      labelStyle={{ selected: { color: '#E8FF64' } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{labels.today[language]}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={require('@/assets/images/tabIcons/home.png')} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="social">
        <NativeTabs.Trigger.Label>{language === 'de' ? 'Community' : 'Social'}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.2" md="groups" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="analysis">
        <NativeTabs.Trigger.Label>{labels.progress[language]}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.bar" md="analytics" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="explore" hidden />
      <NativeTabs.Trigger name="friends" hidden />
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>{labels.profile[language]}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
