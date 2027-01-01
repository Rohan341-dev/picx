import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'picx.auth.token';

function webStorage(): Storage {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new Error('Local storage unavailable');
  }
  return window.localStorage;
}

export async function getToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return webStorage().getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    webStorage().setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      webStorage().removeItem(TOKEN_KEY);
    } catch {
      // Nothing to clear.
    }
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
