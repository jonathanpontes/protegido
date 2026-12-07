function base32ToBytes(base32: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = base32.replace(/=+$/, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = alphabet.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((value >> bits) & 0xff);
    }
  }
  return new Uint8Array(output);
}

async function hmacSha1(key: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API subtle not available');
  }
  const cryptoKey = await subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: { name: 'SHA-1' } },
    false,
    ['sign']
  );
  const signature = await subtle.sign('HMAC', cryptoKey, message);
  return new Uint8Array(signature);
}

export async function generateTotp(
  secret: string,
  timeSeconds: number = Date.now() / 1000
): Promise<{ code: string; remainingSeconds: number }> {
  try {
    if (!secret) return { code: '000000', remainingSeconds: 30 };
    const normalizedSecret = secret.replace(/\s+/g, '').toUpperCase();
    const keyBytes = base32ToBytes(normalizedSecret);
    const step = 30;
    const counter = Math.floor(timeSeconds / step);
    const remainingSeconds = step - (Math.floor(timeSeconds) % step);

    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setUint32(4, counter, false);

    const hmacResult = await hmacSha1(keyBytes, new Uint8Array(buffer));
    const offset = hmacResult[hmacResult.length - 1] & 0x0f;
    const binary =
      ((hmacResult[offset] & 0x7f) << 24) |
      ((hmacResult[offset + 1] & 0xff) << 16) |
      ((hmacResult[offset + 2] & 0xff) << 8) |
      (hmacResult[offset + 3] & 0xff);

    const otp = binary % 1000000;
    const code = otp.toString().padStart(6, '0');
    return { code, remainingSeconds };
  } catch {
    return { code: '000000', remainingSeconds: 30 };
  }
}
