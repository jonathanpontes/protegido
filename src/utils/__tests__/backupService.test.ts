import {
  serializeEncryptedEnvelope,
  deserializeEncryptedEnvelope,
  BackupEntry,
} from '../backupService';
import { bytesToHex, encryptString, hexToBytes, pbkdf2Sha256 } from '../../security/cryptoEngine';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-file-system', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-document-picker', () => ({}));

describe('Backup Portátil Criptografado (.cofre v2 e v1)', () => {
  const sampleEntries: BackupEntry[] = [
    {
      payload: {
        category: 'banco',
        title: 'Itaú',
        fields: { instituicao: 'Itaú', senhaApp: 'S3nh@Forte!2026' },
        updatedAt: 1733700000000,
      },
      totpSecret: 'JBSWY3DPEHPK3PXP',
    },
    {
      payload: {
        category: 'email',
        title: 'Gmail Principal',
        fields: { usuario: 'jonathan@gmail.com', senha: 'Em@ilPass!99' },
        updatedAt: 1733700000000,
      },
    },
  ];

  test('deve serializar e restaurar registros incluindo totpSecret (v2)', () => {
    const raw = serializeEncryptedEnvelope(sampleEntries, 'SenhaBackup@2026');
    const parsed = JSON.parse(raw);

    expect(parsed.format).toBe('COFRE_OFFLINE_BACKUP_V2');
    expect(parsed.version).toBe(2);

    const restored = deserializeEncryptedEnvelope(raw, 'SenhaBackup@2026');
    expect(restored).toEqual(sampleEntries);
    expect(restored[0].totpSecret).toBe('JBSWY3DPEHPK3PXP');
  });

  test('deve manter retrocompatibilidade com arquivos .cofre v1', () => {
    const saltHex = '0123456789abcdef0123456789abcdef';
    const key = pbkdf2Sha256('SenhaV1@2026', hexToBytes(saltHex), 1000, 64);
    const v1Payload = [sampleEntries[1].payload];
    const v1Envelope = JSON.stringify({
      version: 1,
      saltHex,
      iterations: 1000,
      encryptedItems: encryptString(JSON.stringify(v1Payload), bytesToHex(key)),
    });

    const restored = deserializeEncryptedEnvelope(v1Envelope, 'SenhaV1@2026');
    expect(restored).toHaveLength(1);
    expect(restored[0].payload.title).toBe('Gmail Principal');
  });

  test('deve rejeitar senha curta, senha incorreta ou arquivo adulterado', () => {
    expect(() => serializeEncryptedEnvelope(sampleEntries, '123')).toThrow(/6 caracteres/i);

    const raw = serializeEncryptedEnvelope(sampleEntries, 'SenhaCorreta123');
    expect(() => deserializeEncryptedEnvelope(raw, 'SenhaErrada123')).toThrow(/Senha incorreta/i);

    const tampered = JSON.parse(raw);
    tampered.encryptedEntries = tampered.encryptedEntries.slice(0, -2) + 'ff';
    expect(() => deserializeEncryptedEnvelope(JSON.stringify(tampered), 'SenhaCorreta123')).toThrow(
      /Senha incorreta ou arquivo .cofre adulterado/i
    );
  });
});
