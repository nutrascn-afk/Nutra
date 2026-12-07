import { useFonts } from 'expo-font';
import { Inter_300Light, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { translateText, useAppLanguage } from './locale';

const fontsByWeight: Record<string, string> = {
  '300': 'Inter_300Light', '400': 'Inter_400Regular', '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold', '700': 'Inter_700Bold', '800': 'Inter_800ExtraBold',
  '900': 'Inter_800ExtraBold', normal: 'Inter_400Regular', bold: 'Inter_700Bold',
};

export function useNutraFonts() {
  const [loaded] = useFonts({ Inter_300Light, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  return loaded;
}

export function NutraText({ style, children, ...props }: TextProps) {
  useAppLanguage();
  const flattened = StyleSheet.flatten(style) || {};
  const { fontWeight, ...otherStyles } = flattened;
  const fontFamily = fontsByWeight[String(fontWeight ?? '400')] || 'Inter_400Regular';
  const translatedChildren = typeof children === 'string' ? translateText(children) : children;
  return <NativeText {...props} style={[otherStyles, { fontFamily }]}>{translatedChildren}</NativeText>;
}
