import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { bytesToHex, decryptString, encryptString, hexToBytes, pbkdf2Sha256 } from '../security/cryptoEngine';
import { VaultPayload } from '../types/vault';

interface BackupEnvelope {
  version: 1;
  saltHex: string;
  iterations: number;
  encryptedItems: string;
}

export async function exportEncryptedBackup(
  items: VaultPayload[],
  backupPassword: string
): Promise<void> {
  const salt = Crypto.getRandomBytes(16);
  const iterations = 100_000;
  const derivedKey = pbkdf2Sha256(backupPassword, salt, iterations, 64);
  const encryptedItems = encryptString(JSON.stringify(items), bytesToHex(derivedKey));

  const envelope: BackupEnvelope = {
    version: 1,
    saltHex: bytesToHex(salt),
    iterations,
    encryptedItems,
  };

  const fileUri = `${FileSystem.cacheDirectory}backup-cofre-${Date.now()}.cofre`;
  await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(envelope), {
    encoding: FileSystem.EncodingType.UTF8,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/octet-stream',
      dialogTitle: 'Exportar Backup Criptografado (.cofre)',
    });
  }
}

export async function importEncryptedBackup(backupPassword: string): Promise<VaultPayload[] | null> {
  const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
  if (picked.canceled || !picked.assets?.[0]) return null;

  const content = await FileSystem.readAsStringAsync(picked.assets[0].uri, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const envelope: BackupEnvelope = JSON.parse(content);
  const salt = hexToBytes(envelope.saltHex);
  const derivedKey = pbkdf2Sha256(backupPassword, salt, envelope.iterations, 64);
  const decryptedJson = decryptString(envelope.encryptedItems, bytesToHex(derivedKey));
  return JSON.parse(decryptedJson) as VaultPayload[];
}
