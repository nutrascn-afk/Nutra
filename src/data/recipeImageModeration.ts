import * as FileSystem from '../components/nutra-file-system';
import { supabase } from '../components/supabase';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

export async function moderateRecipeText(text: string, kind: 'receta' | 'comentario'): Promise<{ allowed: boolean; message: string }> {
  try {
    const { data: result, error } = await supabase.functions.invoke('moderate-content', { body: { text, kind } });
    if (error || typeof result?.allowed !== 'boolean') return { allowed: false, message: typeof result?.message === 'string' ? result.message : error?.message || 'La revisión de seguridad no está disponible. Inténtalo más tarde.' };
    return { allowed: result.allowed, message: result.allowed ? 'El texto ha pasado la revisión de seguridad.' : 'El texto no cumple las normas de la comunidad. Revísalo y vuelve a intentarlo.' };
  } catch {
    return { allowed: false, message: 'No se pudo conectar con la revisión de seguridad. Inténtalo de nuevo.' };
  }
}

export async function moderateRecipeImage(uri: string, mimeType?: string | null): Promise<{ allowed: boolean; message: string }> {

  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || !('size' in info) || !info.size) return { allowed: false, message: 'No se pudo leer la foto seleccionada.' };
    if (info.size > MAX_IMAGE_BYTES) return { allowed: false, message: 'La foto supera el límite de 8 MB. Elige una imagen más ligera.' };
    const uriExtension = uri.toLowerCase().match(/\.(png|webp|heic|heif)$/)?.[1];
    const type = mimeType?.toLowerCase() || (uriExtension ? `image/${uriExtension}` : 'image/jpeg');
    if (!allowedMimeTypes.has(type)) return { allowed: false, message: 'Formato no compatible. Usa una foto JPEG, PNG, WebP o HEIC.' };
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const { data: result, error } = await supabase.functions.invoke('moderate-content', { body: { image: { base64, mimeType: type } } });
    if (error || typeof result?.allowed !== 'boolean') {
      return { allowed: false, message: typeof result?.message === 'string' ? result.message : error?.message || 'No se pudo completar la revisión. Inténtalo de nuevo más tarde.' };
    }
    return {
      allowed: result.allowed,
      message: result.allowed ? 'La foto ha pasado la revisión de seguridad.' : 'La foto no cumple las normas de la comunidad. Elige otra imagen.',
    };
  } catch {
    return { allowed: false, message: 'No se pudo conectar con la revisión de seguridad. Inténtalo de nuevo.' };
  }
}
