import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import CryptoJS from 'crypto-js';

const MASTER_KEY_ALIAS = 'cofre_offline_master_key_v1';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getOrCreateMasterKey(): Promise<string> {
  let keyHex = await SecureStore.getItemAsync(MASTER_KEY_ALIAS);
  if (!keyHex) {
    const randomBytes = Crypto.getRandomBytes(32); // 256 bits
    keyHex = bytesToHex(randomBytes);
    await SecureStore.setItemAsync(MASTER_KEY_ALIAS, keyHex);
  }
  return keyHex;
}

export async function encryptPassword(plainText: string): Promise<string> {
  const keyHex = await getOrCreateMasterKey();
  const ivBytes = Crypto.getRandomBytes(16); // 128 bits
  const ivHex = bytesToHex(ivBytes);

  const key = CryptoJS.enc.Hex.parse(keyHex);
  const iv = CryptoJS.enc.Hex.parse(ivHex);

  const encrypted = CryptoJS.AES.encrypt(plainText, key, { iv });
  return `${ivHex}:${encrypted.toString()}`;
}

export async function decryptPassword(payload: string): Promise<string> {
  const [ivHex, cipherText] = payload.split(':');
  if (!ivHex || !cipherText) return '';

  const keyHex = await getOrCreateMasterKey();
  const key = CryptoJS.enc.Hex.parse(keyHex);
  const iv = CryptoJS.enc.Hex.parse(ivHex);

  const decrypted = CryptoJS.AES.decrypt(cipherText, key, { iv });
  return decrypted.toString(CryptoJS.enc.Utf8);
}
