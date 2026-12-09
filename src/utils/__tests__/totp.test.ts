import { generateTotp } from '../totp';

describe('TOTP Generator', () => {
  test('generateTotp returns 6-digit code for valid secret', async () => {
    const secret = 'JBSWY3DPEHPK3PXP'; // standard test base32 secret
    const result = await generateTotp(secret, 1700000000);

    expect(result).toHaveProperty('code');
    expect(result).toHaveProperty('remainingSeconds');
    expect(result.code).toHaveLength(6);
    expect(/^\d{6}$/.test(result.code)).toBe(true);
    expect(result.remainingSeconds).toBeGreaterThan(0);
    expect(result.remainingSeconds).toBeLessThanOrEqual(30);
  });

  test('generateTotp handles empty secret gracefully', async () => {
    const result = await generateTotp('', 1700000000);
    expect(result.code).toBe('000000');
    expect(result.remainingSeconds).toBe(30);
  });
});
