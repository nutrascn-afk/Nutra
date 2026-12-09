import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';
import { Colors } from '@/constants/theme';
import { useAppLanguage } from './locale';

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
  // Usamos el navegador web de Expo Router para que cada pestaña abra su ruta real.
  if (Platform.OS === 'web') {
    return (
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#E8FF64',
          tabBarInactiveTintColor: '#8D9085',
          tabBarStyle: {
            backgroundColor: '#10110F',
            borderTopColor: '#30322B',
            height: 62,
            paddingTop: 7,
            paddingBottom: 7,
          },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}>
        <Tabs.Screen name="index" options={{ title: labels.today[language] }} />
        <Tabs.Screen name="explore" options={{ title: labels.progress[language] }} />
        <Tabs.Screen name="analysis" options={{ title: labels.analysis[language] }} />
        <Tabs.Screen name="social" options={{ title: language === 'de' ? 'Community' : 'Social' }} />
        <Tabs.Screen name="friends" options={{ title: labels.friends[language] }} />
        <Tabs.Screen name="profile" options={{ title: labels.profile[language] }} />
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
