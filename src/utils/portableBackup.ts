import {
  BackupEntry,
  ExportBackupResult,
  exportEncryptedBackup,
  importEncryptedBackup,
} from './backupService';

export async function createPortableBackup(
  entries: BackupEntry[],
  password: string,
  mode: 'save' | 'share' = 'save'
): Promise<ExportBackupResult> {
  return await exportEncryptedBackup(entries, password, mode);
}

export async function restorePortableBackup(
  password: string
): Promise<BackupEntry[] | null> {
  return await importEncryptedBackup(password);
}
