import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { NutraText as Text } from './NutraText';

export type PreferenceOption = { value: string; label: string; detail?: string };

export function PreferenceDropdown({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: PreferenceOption[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? options[0];
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((current) => !current)} style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}>
        <View style={styles.selectedCopy}><Text style={styles.selected}>{selected?.label}</Text>{selected?.detail ? <Text style={styles.detail}>{selected.detail}</Text> : null}</View>
        <Text style={styles.chevron}>{open ? '⌃' : '⌄'}</Text>
      </Pressable>
      {open && <View style={styles.options}>{options.map((option) => <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: option.value === value }} onPress={() => { onChange(option.value); setOpen(false); }} style={[styles.option, option.value === value && styles.optionSelected]}><View style={styles.selectedCopy}><Text style={[styles.optionLabel, option.value === value && styles.optionLabelSelected]}>{option.label}</Text>{option.detail ? <Text style={styles.detail}>{option.detail}</Text> : null}</View>{option.value === value && <Text style={styles.check}>✓</Text>}</Pressable>)}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 15, zIndex: 1 },
  label: { color: '#A9ACA1', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 7 },
  trigger: { minHeight: 58, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 15, borderWidth: 1, borderColor: '#34362E', backgroundColor: '#151612', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectedCopy: { flex: 1 },
  selected: { color: '#F1F2EB', fontSize: 14, fontWeight: '600' },
  detail: { color: '#92958A', fontSize: 11, marginTop: 3 },
  chevron: { color: '#DFFF70', fontSize: 21, paddingHorizontal: 5 },
  options: { marginTop: 6, padding: 5, borderRadius: 15, borderWidth: 1, borderColor: '#34362E', backgroundColor: '#1B1C18' },
  option: { minHeight: 45, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionSelected: { backgroundColor: '#292B22' },
  optionLabel: { color: '#D1D3C9', fontSize: 13, fontWeight: '500' },
  optionLabelSelected: { color: '#DFFF70' },
  check: { color: '#DFFF70', fontSize: 15, fontWeight: '700', paddingHorizontal: 6 },
  pressed: { opacity: 0.75 },
});
