import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { Colors } from '@/constants/theme';
import { useAppLanguage } from './locale';

function AnimatedTabItem({ route, index, state, descriptors, navigation }: any) {
  const focused = state.index === index;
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

  const color = focused ? '#E8FF64' : '#8D9085';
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
      style={{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingTop: 6, paddingBottom: 5 }}
    >
      <Animated.View style={{ alignItems: 'center', justifyContent: 'center', gap: 2, transform: [{ scale }] }}>
        {icon}
        <Text numberOfLines={1} style={{ color, fontSize: focused ? 11 : 10, fontWeight: focused ? '800' : '600' }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function AnimatedTabBar(props: any) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch', height: 66, paddingHorizontal: 5, paddingTop: 3, paddingBottom: 3, backgroundColor: '#10110F', borderTopWidth: 1, borderTopColor: '#30322B' }}>
      {props.state.routes.map((route: any, index: number) => (
        <AnimatedTabItem key={route.key} route={route} index={index} state={props.state} descriptors={props.descriptors} navigation={props.navigation} />
      ))}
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
    friends: { es: 'Amigos', en: 'Friends', fr: 'Amis', de: 'Freunde', it: 'Amici', pt: 'Amigos' },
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
        <Tabs.Screen name="explore" options={{ title: labels.progress[language], tabBarIcon: ({ color, size }) => <Text style={{ color, fontSize: size }}>▦</Text> }} />
        <Tabs.Screen name="analysis" options={{ title: labels.analysis[language], tabBarIcon: ({ color, size }) => <Text style={{ color, fontSize: size }}>▥</Text> }} />
        <Tabs.Screen name="social" options={{ title: language === 'de' ? 'Community' : 'Social', tabBarIcon: ({ color, size }) => <Text style={{ color, fontSize: size }}>◎</Text> }} />
        <Tabs.Screen name="friends" options={{ title: labels.friends[language], tabBarIcon: ({ color, size }) => <Text style={{ color, fontSize: size }}>♧</Text> }} />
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
      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Label>{labels.progress[language]}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="analysis">
        <NativeTabs.Trigger.Label>{labels.analysis[language]}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.bar" md="analytics" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="social">
        <NativeTabs.Trigger.Label>{language === 'de' ? 'Community' : 'Social'}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.2" md="groups" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="friends">
        <NativeTabs.Trigger.Label>{labels.friends[language]}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.2" md="group" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>{labels.profile[language]}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
