import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import {
  bytesToHex,
  decryptString,
  encryptString,
  hexToBytes,
  pbkdf2Sha256,
} from '../security/cryptoEngine';
import { VaultPayload } from '../types/vault';

export interface BackupEntry {
  payload: VaultPayload;
  totpSecret?: string;
}

interface BackupEnvelopeV1 {
  version: 1;
  saltHex: string;
  iterations: number;
  encryptedItems: string;
}

interface BackupEnvelopeV2 {
  format: 'COFRE_OFFLINE_BACKUP_V2';
  version: 2;
  createdAt: string;
  saltHex: string;
  iterations: number;
  encryptedEntries: string;
}

type AnyBackupEnvelope = BackupEnvelopeV1 | BackupEnvelopeV2;

export interface ExportBackupResult {
  status: 'saved' | 'shared' | 'cancelled';
  fileName?: string;
}

function buildBackupFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours()
  )}-${pad(now.getMinutes())}`;
  return `backup-cofre-${stamp}.cofre`;
}

export function serializeEncryptedEnvelope(
  entries: BackupEntry[],
  backupPassword: string
): string {
  if (!backupPassword || backupPassword.length < 6) {
    throw new Error('A senha do backup deve ter pelo menos 6 caracteres.');
  }
  const salt = Crypto.getRandomBytes(16);
  const iterations = 100_000;
  const derivedKey = pbkdf2Sha256(backupPassword, salt, iterations, 64);
  const encryptedEntries = encryptString(JSON.stringify(entries), bytesToHex(derivedKey));

  const envelope: BackupEnvelopeV2 = {
    format: 'COFRE_OFFLINE_BACKUP_V2',
    version: 2,
    createdAt: new Date().toISOString(),
    saltHex: bytesToHex(salt),
    iterations,
    encryptedEntries,
  };

  return JSON.stringify(envelope, null, 2);
}

export function deserializeEncryptedEnvelope(
  rawContent: string,
  backupPassword: string
): BackupEntry[] {
  let parsed: AnyBackupEnvelope;
  try {
    parsed = JSON.parse(rawContent.trim()) as AnyBackupEnvelope;
  } catch {
    throw new Error('O arquivo selecionado não é um backup .cofre válido.');
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.saltHex || !parsed.iterations) {
    throw new Error('Estrutura do arquivo .cofre inválida ou incompatível.');
  }

  const salt = hexToBytes(parsed.saltHex);
  const derivedKey = pbkdf2Sha256(backupPassword, salt, parsed.iterations, 64);
  const keyHex = bytesToHex(derivedKey);

  if (parsed.version === 2 && 'encryptedEntries' in parsed) {
    let decryptedJson: string;
    try {
      decryptedJson = decryptString(parsed.encryptedEntries, keyHex);
    } catch {
      throw new Error('Senha incorreta ou arquivo .cofre adulterado.');
    }
    const entries = JSON.parse(decryptedJson) as BackupEntry[];
    if (!Array.isArray(entries)) {
      throw new Error('Conteúdo do backup corrompido.');
    }
    return entries;
  }

  if (parsed.version === 1 && 'encryptedItems' in parsed) {
    let decryptedJson: string;
    try {
      decryptedJson = decryptString(parsed.encryptedItems, keyHex);
    } catch {
      throw new Error('Senha incorreta ou arquivo .cofre adulterado.');
    }
    const payloads = JSON.parse(decryptedJson) as VaultPayload[];
    if (!Array.isArray(payloads)) {
      throw new Error('Conteúdo do backup v1 corrompido.');
    }
    return payloads.map((payload) => ({ payload }));
  }

  throw new Error('Versão de arquivo .cofre não suportada.');
}

async function readPickedFileSafely(uri: string): Promise<string> {
  // 1. Leitura direta (funciona para URIs file:// já copiadas para o cache)
  try {
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch {
    // segue para fallbacks de content:// no Android
  }

  // 2. Copiar URI para cache local temporário e ler
  try {
    const tempDest = `${FileSystem.cacheDirectory}import-temp-${Date.now()}.cofre`;
    await FileSystem.copyAsync({ from: uri, to: tempDest });
    const text = await FileSystem.readAsStringAsync(tempDest, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    await FileSystem.deleteAsync(tempDest, { idempotent: true }).catch(() => {});
    return text;
  } catch {
    // segue para fallback SAF
  }

  // 3. Leitura via StorageAccessFramework (para URIs content:// do Android)
  if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
    return await FileSystem.StorageAccessFramework.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  }

  throw new Error('Não foi possível ler o arquivo selecionado no armazenamento do aparelho.');
}

export async function exportEncryptedBackup(
  entries: BackupEntry[],
  backupPassword: string,
  mode: 'save' | 'share' = 'save'
): Promise<ExportBackupResult> {
  const serialized = serializeEncryptedEnvelope(entries, backupPassword);
  const fileName = buildBackupFilename();

  // Modo 1 (Padrão no Android): Salvar diretamente na pasta escolhida (Downloads, Documentos, etc.)
  if (mode === 'save' && Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
    const permissions =
      await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permissions.granted) {
      return { status: 'cancelled' };
    }

    const createdUri = await FileSystem.StorageAccessFramework.createFileAsync(
      permissions.directoryUri,
      fileName,
      'application/json'
    );

    await FileSystem.writeAsStringAsync(createdUri, serialized, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    return { status: 'saved', fileName };
  }

  // Modo 2: Compartilhar via folha nativa do sistema
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!baseDir) {
    throw new Error('Diretório temporário indisponível no dispositivo.');
  }

  const fileUri = `${baseDir}${fileName}`;
  await FileSystem.writeAsStringAsync(fileUri, serialized, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/json',
      dialogTitle: 'Exportar Backup Criptografado (.cofre)',
      UTI: 'public.json',
    });
    return { status: 'shared', fileName };
  }

  throw new Error('O compartilhamento de arquivos não está disponível neste aparelho.');
}

export async function importEncryptedBackup(
  backupPassword: string
): Promise<BackupEntry[] | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return null;
  }

  const asset = picked.assets[0];
  const content = await readPickedFileSafely(asset.uri);
  return deserializeEncryptedEnvelope(content, backupPassword);
}
