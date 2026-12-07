import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';

const sections = [
  { title: 'Qué datos usa Nutra', body: 'Nutra usa el correo electrónico para crear y proteger tu cuenta. El nombre, las preferencias, los objetivos y las comidas registradas se guardan en el dispositivo. Si inicias sesión con Supabase, una copia privada de esos archivos se sincroniza con tu cuenta. Las recetas que eliges publicar se guardan en la comunidad para que otros usuarios puedan verlas; sus fotos se almacenan en el bucket público de recetas después de la revisión de seguridad. Las imágenes privadas y de perfil permanecen en el teléfono.' },
  { title: 'Datos de salud', body: 'La edad, el sexo biológico, la altura, el peso y cualquier dato personal relacionado con insulina permanecen en el almacenamiento local del dispositivo y no se incluyen en la copia de Supabase. Nutra no mide la glucosa ni calcula dosis de medicamentos. Las cifras nutricionales son estimaciones y no sustituyen el consejo profesional.' },
  { title: 'Revisión de seguridad social', body: 'Cuando envías una receta pública, Nutra puede enviar el texto y la foto seleccionada al servidor de revisión y a Google Gemini para detectar contenido sexual, imágenes explícitas, acoso, odio, amenazas, violencia o datos personales. Esos datos se procesan conforme a las políticas del proveedor. Los comentarios enviados para revisión también pueden procesarse de esta forma. Si el servicio no está disponible, la publicación o el comentario se bloquea.' },
  { title: 'Recetas, comentarios y reportes', body: 'Las recetas públicas se muestran a otras cuentas después de pasar la revisión preventiva del servidor. Los comentarios también se revisan antes de publicarse, y los likes se guardan en Supabase. Las recetas privadas permanecen en el dispositivo y en tu copia privada. Si reportas contenido con una sesión online activa, la referencia, el motivo y, si es un comentario, su texto se envían a Supabase y quedan en una cola privada accesible solo para moderadores autorizados, que pueden revisar, resolver, descartar o retirar contenido. Si no hay conexión o sesión, el reporte solo se conserva localmente y la app te lo indica.' },
  { title: 'Conservación, exportación y eliminación', body: 'Los datos locales permanecen hasta que los elimines desde la app o borres los datos de Nutra del dispositivo. Puedes exportar tus datos desde Perfil → Cuenta y privacidad. El botón Eliminar cuenta y datos solicita borrar tu cuenta online y sus datos asociados, además del almacenamiento local de Nutra. Los reportes ligados a tu cuenta también se eliminan al borrar la cuenta.' },
  { title: 'Contacto', body: 'Para consultas sobre privacidad o para comunicar un problema de seguridad en la comunidad, escribe a nutrascn@gmail.com.' },
];

export default function PrivacyScreen({ onClose }: { onClose?: () => void }) {
  const router = useRouter();
  const fontsLoaded = useNutraFonts();
  if (!fontsLoaded) return <SafeAreaView style={styles.safe} />;
  return <SafeAreaView style={styles.safe}>
    <StatusBar style="light" />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Pressable accessibilityRole="button" onPress={() => onClose ? onClose() : router.back()} style={styles.back}><Text style={styles.backText}>‹  Perfil</Text></Pressable>
      <Text style={styles.eyebrow}>NUTRA · TRANSPARENCIA</Text>
      <Text style={styles.title}>Política de privacidad</Text>
      <Text style={styles.updated}>Actualizada el 27 de octubre de 2026</Text>
      <Text style={styles.lead}>Aquí explicamos qué se guarda, qué sale del dispositivo y cómo puedes controlar tus datos.</Text>
      {sections.map((section, index) => <View key={section.title} style={styles.card}>
        <View style={styles.sectionHeader}><Text style={styles.number}>{String(index + 1).padStart(2, '0')}</Text><Text style={styles.sectionTitle}>{section.title}</Text></View>
        <Text style={styles.body}>{section.body}</Text>
      </View>)}
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL('mailto:nutrascn@gmail.com'); }} style={styles.contact}><Text style={styles.contactText}>Contactar con Nutra  ↗</Text></Pressable>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0C0D0B' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 40 },
  back: { alignSelf: 'flex-start', paddingVertical: 10, paddingRight: 16 }, backText: { color: '#E8FF64', fontSize: 13, fontWeight: '700' },
  eyebrow: { color: '#B8C275', fontSize: 9, fontWeight: '800', letterSpacing: 1.8, marginTop: 17 },
  title: { color: '#F3F4EE', fontSize: 27, lineHeight: 34, fontWeight: '800', marginTop: 8 },
  updated: { color: '#777A70', fontSize: 10, marginTop: 7 },
  lead: { color: '#B9BBAF', fontSize: 13, lineHeight: 20, marginTop: 15, marginBottom: 8 },
  card: { padding: 16, marginTop: 10, borderRadius: 18, backgroundColor: '#171815', borderWidth: 1, borderColor: '#30312C' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 }, number: { color: '#DFFF70', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  sectionTitle: { flex: 1, color: '#F3F4EE', fontSize: 13, fontWeight: '700' },
  body: { color: '#A6A89F', fontSize: 11, lineHeight: 18, marginTop: 10 },
  contact: { alignItems: 'center', marginTop: 17, padding: 14, borderRadius: 14, backgroundColor: '#202119' }, contactText: { color: '#E8FF64', fontSize: 11, fontWeight: '700' },
});
