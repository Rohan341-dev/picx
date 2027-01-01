/**
 * RFC 4122 v4 UUID.
 *
 * React Native's Hermes has no `crypto.randomUUID` unless `expo-crypto` is
 * installed (it is not a dependency of this app), so fall back to a small
 * Math.random helper. Browsers expose `crypto.randomUUID` natively — use it
 * when present so web gets the strong generator for free.
 */
export function uuidv4(): string {
  const webCrypto = (globalThis as { crypto?: { randomUUID?: () => string } })
    .crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
