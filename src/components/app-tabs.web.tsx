import { Tabs } from 'expo-router';
import { Text, View } from 'react-native';
import { useAppLanguage } from './locale';

const titles = {
  today: { es: 'Hoy', en: 'Today', fr: 'Aujourd’hui', de: 'Heute', it: 'Oggi', pt: 'Hoje' },
  progress: { es: 'Progreso', en: 'Progress', fr: 'Progrès', de: 'Fortschritt', it: 'Progressi', pt: 'Progresso' },
  profile: { es: 'Perfil', en: 'Profile', fr: 'Profil', de: 'Profil', it: 'Profilo', pt: 'Perfil' },
};

function PeopleGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 2 }}>
      <View style={{ alignItems: 'center', width: 11 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
        <View style={{ width: 11, height: 8, marginTop: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: color }} />
      </View>
      <View style={{ alignItems: 'center', width: 11, marginTop: 3 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
        <View style={{ width: 10, height: 7, marginTop: 2, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: color }} />
      </View>
    </View>
  );
}

function ProfileGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.7, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, marginTop: 1 }} />
      <View style={{ width: 11, height: 6, marginTop: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: color }} />
    </View>
  );
}

export default function AppTabsWeb() {
  const language = useAppLanguage();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#E8FF64',
        tabBarInactiveTintColor: '#A3A69C',
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontSize: 9, lineHeight: 12, fontWeight: '600', marginBottom: 2 },
        tabBarItemStyle: { minWidth: 0, paddingTop: 5 },
        tabBarStyle: {
          position: 'absolute',
          left: 12,
          right: 12,
          bottom: 8,
          maxWidth: 420,
          alignSelf: 'center',
          height: 64,
          paddingTop: 3,
          paddingBottom: 4,
          borderRadius: 32,
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.22)',
          backgroundColor: 'rgba(25,27,24,0.96)',
          elevation: 12,
          shadowColor: '#000000',
          shadowOpacity: 0.32,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 5 },
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: titles.today[language],
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 22, lineHeight: 25 }}>⌂</Text>,
        }}
      />
      <Tabs.Screen
        name="social"
        options={{
          title: 'Social',
          tabBarIcon: ({ color }) => <PeopleGlyph color={color} />,
        }}
      />
      <Tabs.Screen
        name="analysis"
        options={{
          title: titles.progress[language],
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 20, lineHeight: 24 }}>🔥</Text>,
        }}
      />
      <Tabs.Screen name="explore" options={{ href: null }} />
      <Tabs.Screen name="friends" options={{ href: null }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: titles.profile[language],
          tabBarIcon: ({ color }) => <ProfileGlyph color={color} />,
        }}
      />
      <Tabs.Screen name="privacy" options={{ href: null }} />
      <Tabs.Screen name="micronutrients" options={{ href: null }} />
      <Tabs.Screen name="moderation" options={{ href: null }} />
      <Tabs.Screen name="_sitemap" options={{ href: null }} />
    </Tabs>
  );
}
