import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import {
  isValidOpaqueBearerToken,
  MOBILE_CALLBACK_URI,
  type MobileTokenStore,
} from './auth';

const SESSION_TOKEN_KEY = 'polymatik.session_token.v1';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** Hardware-backed Keychain / Keystore adapter (never AsyncStorage). */
export function createSecureTokenStore(): MobileTokenStore {
  return {
    async getToken() {
      try {
        const stored = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
        return isValidOpaqueBearerToken(stored) ? stored : null;
      } catch {
        return null;
      }
    },
    async setToken(value: string) {
      if (!isValidOpaqueBearerToken(value)) {
        throw new TypeError('Invalid session token.');
      }
      await SecureStore.setItemAsync(SESSION_TOKEN_KEY, value, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    },
    async clearToken() {
      try {
        await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
      } catch {
        // Best-effort clear; callers always wipe in-memory identity too.
      }
    },
  };
}

/** Generate CSPRNG OAuth state and PKCE S256 verifier/challenge via expo-crypto. */
export async function generatePkceMaterial(): Promise<{
  state: string;
  verifier: string;
  challenge: string;
}> {
  const state = toBase64Url(Crypto.getRandomBytes(24));
  const verifier = toBase64Url(Crypto.getRandomBytes(48));
  const digestBase64 = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: Crypto.CryptoEncoding.BASE64 },
  );
  const challenge = digestBase64
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  return { state, verifier, challenge };
}

export type MobileAuthBrowserResult =
  | { type: 'success'; url: string }
  | { type: 'cancel' }
  | { type: 'error' };

/** Launch ASWebAuthenticationSession / Chrome Custom Tabs (never embedded WebView). */
export async function openMobileAuthSession(
  startUrl: string,
): Promise<MobileAuthBrowserResult> {
  try {
    const result = await WebBrowser.openAuthSessionAsync(
      startUrl,
      MOBILE_CALLBACK_URI,
    );
    if (result.type === 'success' && typeof result.url === 'string') {
      return { type: 'success', url: result.url };
    }
    if (result.type === 'cancel' || result.type === 'dismiss') {
      return { type: 'cancel' };
    }
    return { type: 'error' };
  } catch {
    return { type: 'error' };
  }
}
