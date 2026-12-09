import {
  encryptString,
  decryptString,
  pbkdf2Sha256,
  bytesToHex,
  hexToBytes,
  generateStrongPassword,
} from '../cryptoEngine';
import * as Crypto from 'expo-crypto';

describe('Crypto Engine', () => {
  const masterKeyHex = bytesToHex(Crypto.getRandomBytes(64));

  test('encryptString and decryptString round-trip successfully', () => {
    const plainText = 'Hello Secure Vault! Senha Super Secreta 123!@#';
    const encrypted = encryptString(plainText, masterKeyHex);

    expect(typeof encrypted).toBe('string');
    expect(encrypted.split(':')).toHaveLength(3); // iv:cipher:mac

    const decrypted = decryptString(encrypted, masterKeyHex);
    expect(decrypted).toBe(plainText);
  });

  test('decryptString throws on tampered ciphertext or wrong key', () => {
    const plainText = 'Confidential data';
    const encrypted = encryptString(plainText, masterKeyHex);

    const wrongKeyHex = bytesToHex(Crypto.getRandomBytes(64));
    expect(() => decryptString(encrypted, wrongKeyHex)).toThrow();

    const [iv, cipher, mac] = encrypted.split(':');
    const tampered = `${iv}:${cipher}00:${mac}`;
    expect(() => decryptString(tampered, masterKeyHex)).toThrow();
  });

  test('pbkdf2Sha256 derives consistent keys', () => {
    const salt = Crypto.getRandomBytes(16);
    const password = 'my-master-password';
    const key1 = pbkdf2Sha256(password, salt, 1000, 32);
    const key2 = pbkdf2Sha256(password, salt, 1000, 32);

    expect(bytesToHex(key1)).toBe(bytesToHex(key2));
    expect(key1.length).toBe(32);
  });

  test('generateStrongPassword generates secure random password', () => {
    const pwd1 = generateStrongPassword(20);
    const pwd2 = generateStrongPassword(20);

    expect(pwd1.length).toBe(20);
    expect(pwd2.length).toBe(20);
    expect(pwd1).not.toBe(pwd2);
  });
});
