export type Intention = 'lose' | 'maintain' | 'gain' | 'health' | 'habits';

export const intentionOptions: {
  value: Intention;
  label: string;
  detail: string;
  icon: string;
}[] = [
  { value: 'lose', label: 'Perder peso', detail: 'Avanzar con calma y constancia', icon: '◒' },
  { value: 'maintain', label: 'Mantener mi peso', detail: 'Conservar el equilibrio que tengo', icon: '≈' },
  { value: 'gain', label: 'Ganar músculo', detail: 'Apoyar mi entrenamiento y recuperación', icon: '↗' },
  { value: 'health', label: 'Salud', detail: 'Registra carbohidratos y consulta en Hoy la pauta de insulina que te haya indicado tu profesional. Nutra no calcula ni modifica dosis.', icon: '✚' },
  { value: 'habits', label: 'Controlar hábitos', detail: 'Conocer mejor mi alimentación diaria', icon: '↻' },
];

export function focusForIntention(intention: Intention) {
  return intentionOptions.find((option) => option.value === intention)?.label ?? 'Controlar hábitos';
}

export function intentionForFocus(focus?: string): Intention | undefined {
  return intentionOptions.find((option) => option.label === focus)?.value
    ?? (focus === 'Perder grasa' ? 'lose' : focus === 'Mejorar mis hábitos' ? 'habits' : undefined);
}
