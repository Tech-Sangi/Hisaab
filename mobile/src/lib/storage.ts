import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

/* The session token lives in Android's encrypted store. The browser preview (development only) has no
   secure store, so it falls back to localStorage there. */
const TOKEN = 'hisaab.session';

export async function loadToken(): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(TOKEN) ?? null;
  return SecureStore.getItemAsync(TOKEN);
}

export async function saveToken(value: string | null) {
  if (Platform.OS === 'web') {
    if (value) globalThis.localStorage?.setItem(TOKEN, value); else globalThis.localStorage?.removeItem(TOKEN);
    return;
  }
  if (value) await SecureStore.setItemAsync(TOKEN, value); else await SecureStore.deleteItemAsync(TOKEN);
}

/* Preferences and on-device drafts: not secret, so ordinary app storage. */
export async function getPref(key: string): Promise<string | null> {
  return AsyncStorage.getItem('hisaab.' + key);
}
export async function setPref(key: string, value: string | null) {
  if (value === null) return AsyncStorage.removeItem('hisaab.' + key);
  return AsyncStorage.setItem('hisaab.' + key, value);
}
export async function getJSON<T>(key: string): Promise<T | null> {
  try { const raw = await getPref(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
export function setJSON(key: string, value: unknown) {
  return setPref(key, value === null ? null : JSON.stringify(value));
}
