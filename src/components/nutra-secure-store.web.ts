import AsyncStorage from '@react-native-async-storage/async-storage';

// SecureStore is native-only. Store non-secret app state in browser storage;
// never persist passwords in the web build.
const isPasswordKey = (key: string) => key === 'nutra.auth.pending-signup-password.v1' || key.startsWith('nutra.auth.email-password.');

export const isAvailableAsync = async () => typeof window !== 'undefined';
export const getItemAsync = (key: string) => isPasswordKey(key) ? Promise.resolve(null) : AsyncStorage.getItem(key);
export const setItemAsync = (key: string, value: string) => isPasswordKey(key) ? Promise.resolve() : AsyncStorage.setItem(key, value);
export const deleteItemAsync = (key: string) => AsyncStorage.removeItem(key);

