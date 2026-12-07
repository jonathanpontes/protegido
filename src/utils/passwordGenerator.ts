import * as Crypto from 'expo-crypto';

export function generateStrongPassword(length: number = 16): string {
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const numbers = '0123456789';
  const symbols = '!@#$%^&*()_+-=[]{}|;:,.<>?';
  const allChars = uppercase + lowercase + numbers + symbols;

  const randomBytes = Crypto.getRandomBytes(length);
  let result = '';
  for (let i = 0; i < length; i++) {
    const idx = randomBytes[i] % allChars.length;
    result += allChars[idx];
  }
  return result;
}

export interface VaultAuditResult {
  totalRecords: number;
  weakPasswords: string[];
  reusedPasswords: string[];
  outdatedRecords: string[];
}

export function auditVault(
  records: { id: string; title: string; fields: Record<string, string>; updatedAt: number }[]
): VaultAuditResult {
  const weakPasswords: string[] = [];
  const passwordCounts: Record<string, string[]> = {};
  const outdatedRecords: string[] = [];
  const now = Date.now();
  const DAYS_180_MS = 180 * 24 * 60 * 60 * 1000;

  for (const record of records) {
    if (now - record.updatedAt > DAYS_180_MS) {
      outdatedRecords.push(record.title);
    }
    for (const [key, val] of Object.entries(record.fields)) {
      if (
        (key.toLowerCase().includes('senha') || key.toLowerCase().includes('password')) &&
        val
      ) {
        if (val.length < 8 || /^[0-9]+$/.test(val) || /^[a-zA-Z]+$/.test(val)) {
          if (!weakPasswords.includes(record.title)) {
            weakPasswords.push(record.title);
          }
        }
        if (!passwordCounts[val]) {
          passwordCounts[val] = [];
        }
        passwordCounts[val].push(record.title);
      }
    }
  }

  const reusedPasswords: string[] = [];
  for (const [, titles] of Object.entries(passwordCounts)) {
    if (titles.length > 1) {
      for (const t of titles) {
        if (!reusedPasswords.includes(t)) {
          reusedPasswords.push(t);
        }
      }
    }
  }

  return {
    totalRecords: records.length,
    weakPasswords,
    reusedPasswords,
    outdatedRecords,
  };
}
