import { exportEncryptedBackup, importEncryptedBackup } from './backupService';
import { VaultPayload } from '../types/vault';

export async function createPortableBackup(items: VaultPayload[], password: string): Promise<void> {
  await exportEncryptedBackup(items, password);
}

export async function restorePortableBackup(password: string): Promise<VaultPayload[] | null> {
  return await importEncryptedBackup(password);
}
