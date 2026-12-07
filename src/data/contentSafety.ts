/** Lightweight client-side checks for user-written community content. */
const blockedTerms = [
  'idiota', 'idiotas', 'imbecil', 'imbeciles', 'estupido', 'estupida', 'estupidos', 'estupidas',
  'pendejo', 'pendeja', 'pendejos', 'pendejas', 'cabron', 'cabrona', 'cabrones', 'gilipollas',
  'zorra', 'puto', 'puta', 'maricon', 'maricona', 'mierda', 'sudaca', 'negrata', 'fuck', 'fucking', 'shit', 'bitch',
  'asshole', 'bastard', 'retard', 'nigger', 'faggot', 'whore', 'slut',
];

const hostilePhrases = [
  /\b(te voy a matar|voy a matarte|deberias morir|te mereces morir|ojala te mueras|matate|suicidate|hazte dano|te voy a hacer dano)\b/,
  /\b(i will kill you|i am going to kill you|you should die|you deserve to die|go kill yourself|kill yourself|i will hurt you)\b/,
];
const sexualTerms = [
  'sexo', 'sexual', 'sexuales', 'pornografia', 'porno', 'desnudo', 'desnuda', 'desnudos', 'desnudas',
  'genitales', 'pene', 'vagina', 'vulva', 'masturbacion', 'masturbar', 'felacion', 'sexo oral',
  'nudes', 'nude', 'blowjob', 'porn', 'pornography', 'masturbation', 'dick pic', 'send nudes',
];

export function getUserContentSafetyIssue(value: string): string | null {
  const normalized = value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value)) return 'No publiques correos personales ni datos de contacto.';
  if (/(?:\+?\d[\d\s().-]{7,}\d)/.test(value)) return 'No publiques números de teléfono ni datos de contacto.';
  if (hostilePhrases.some((phrase) => phrase.test(normalized))) return 'El texto contiene amenazas o incita a hacerse daño. Cámbialo antes de continuar.';
  if (sexualTerms.some((term) => new RegExp(`(^|[^a-z0-9])${term.split('').map((char) => /[a-z0-9]/.test(char) ? char : '\\s*').join('')}($|[^a-z0-9])`).test(normalized))) return 'No se permiten comentarios ni contenido sexual. Edita el texto antes de continuar.';
  const words = new Set(normalized.replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter(Boolean));
  const obfuscatedTerm = (term: string) => new RegExp(`(^|[^a-z0-9])${[...term].join('[^a-z0-9]*')}($|[^a-z0-9])`);
  if (blockedTerms.some((term) => words.has(term) || obfuscatedTerm(term).test(normalized))) return 'El texto contiene insultos o lenguaje ofensivo dirigido a otras personas. Edítalo antes de continuar.';
  return null;
}
