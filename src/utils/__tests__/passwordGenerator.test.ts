import { generateStrongPassword, auditVault } from '../passwordGenerator';

describe('passwordGenerator & auditVault', () => {
  test('generateStrongPassword generates password with default length 16', () => {
    const pwd = generateStrongPassword();
    expect(pwd.length).toBe(16);
  });

  test('generateStrongPassword generates password with custom length', () => {
    const pwd = generateStrongPassword(24);
    expect(pwd.length).toBe(24);
  });

  test('auditVault detects weak, reused, and outdated passwords', () => {
    const now = Date.now();
    const DAYS_200_AGO = now - 200 * 24 * 60 * 60 * 1000;

    const records: { id: string; title: string; fields: Record<string, string>; updatedAt: number }[] = [
      {
        id: '1',
        title: 'Banco X',
        fields: { senha: '123' }, // weak (too short / numbers only)
        updatedAt: now,
      },
      {
        id: '2',
        title: 'Email Y',
        fields: { password: 'abc' }, // weak (too short / letters only)
        updatedAt: DAYS_200_AGO, // outdated (> 180 days)
      },
      {
        id: '3',
        title: 'Site Z',
        fields: { password: 'sharedPassword123!' },
        updatedAt: now,
      },
      {
        id: '4',
        title: 'Site W',
        fields: { password: 'sharedPassword123!' }, // reused
        updatedAt: now,
      },
    ];

    const audit = auditVault(records);

    expect(audit.totalRecords).toBe(4);
    expect(audit.weakPasswords).toContain('Banco X');
    expect(audit.weakPasswords).toContain('Email Y');
    expect(audit.reusedPasswords).toContain('Site Z');
    expect(audit.reusedPasswords).toContain('Site W');
    expect(audit.outdatedRecords).toContain('Email Y');
  });
});
