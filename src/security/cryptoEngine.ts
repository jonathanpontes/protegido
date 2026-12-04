import * as Crypto from 'expo-crypto';

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16);
  }
  return out;
}

function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const res = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    res.set(a, offset);
    offset += a.length;
  }
  return res;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const padLen = ((data.length + 8) >> 6) * 64 + 64;
  const padded = new Uint8Array(padLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((val, idx) => outView.setUint32(idx * 4, val, false));
  return out;
}

export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const k = key.length > 64 ? sha256(key) : key;
  const ipad = new Uint8Array(64).fill(0x36);
  const opad = new Uint8Array(64).fill(0x5c);
  for (let i = 0; i < k.length; i++) {
    ipad[i] ^= k[i];
    opad[i] ^= k[i];
  }
  return sha256(concatBytes(opad, sha256(concatBytes(ipad, message))));
}

export function pbkdf2Sha256(
  password: string,
  salt: Uint8Array,
  iterations = 100_000,
  dkLen = 64
): Uint8Array {
  const passBytes = utf8ToBytes(password);
  const blocks = Math.ceil(dkLen / 32);
  const out = new Uint8Array(blocks * 32);

  for (let block = 1; block <= blocks; block++) {
    const blockIdx = new Uint8Array(4);
    new DataView(blockIdx.buffer).setUint32(0, block, false);
    let u = hmacSha256(passBytes, concatBytes(salt, blockIdx));
    const t = new Uint8Array(u);
    for (let i = 1; i < iterations; i++) {
      u = hmacSha256(passBytes, u);
      for (let j = 0; j < 32; j++) t[j] ^= u[j];
    }
    out.set(t, (block - 1) * 32);
  }
  return out.slice(0, dkLen);
}

const SBOX = new Uint8Array(256);
const INV_SBOX = new Uint8Array(256);

function xtime(x: number): number {
  return ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;
}

function gfMul(a: number, b: number): number {
  let res = 0;
  let aa = a;
  let bb = b;
  for (let i = 0; i < 8; i++) {
    if (bb & 1) res ^= aa;
    aa = xtime(aa);
    bb >>= 1;
  }
  return res;
}

(function initAesTables() {
  for (let i = 0; i < 256; i++) {
    let inv = i === 0 ? 0 : 1;
    if (i !== 0) {
      let base = i;
      for (let exp = 254; exp > 0; exp >>= 1) {
        if (exp & 1) inv = gfMul(inv, base);
        base = gfMul(base, base);
      }
    }
    const s =
      inv ^
      ((inv << 1) | (inv >>> 7)) ^
      ((inv << 2) | (inv >>> 6)) ^
      ((inv << 3) | (inv >>> 5)) ^
      ((inv << 4) | (inv >>> 4)) ^
      0x63;
    SBOX[i] = s & 0xff;
    INV_SBOX[s & 0xff] = i;
  }
})();

const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40];

function expandKey256(key: Uint8Array): Uint8Array {
  const rk = new Uint8Array(240);
  rk.set(key.slice(0, 32));
  let bytesGen = 32;
  let rconIdx = 0;
  const temp = new Uint8Array(4);

  while (bytesGen < 240) {
    temp.set(rk.slice(bytesGen - 4, bytesGen));
    if (bytesGen % 32 === 0) {
      const t0 = temp[0];
      temp[0] = SBOX[temp[1]] ^ RCON[rconIdx++];
      temp[1] = SBOX[temp[2]];
      temp[2] = SBOX[temp[3]];
      temp[3] = SBOX[t0];
    } else if (bytesGen % 32 === 16) {
      for (let i = 0; i < 4; i++) temp[i] = SBOX[temp[i]];
    }
    for (let i = 0; i < 4; i++) {
      rk[bytesGen] = rk[bytesGen - 32] ^ temp[i];
      bytesGen++;
    }
  }
  return rk;
}

function addRoundKey(state: Uint8Array, rk: Uint8Array, round: number) {
  const off = round * 16;
  for (let i = 0; i < 16; i++) state[i] ^= rk[off + i];
}

function encryptBlock(block: Uint8Array, rk: Uint8Array): Uint8Array {
  const s = new Uint8Array(block);
  addRoundKey(s, rk, 0);

  for (let r = 1; r <= 14; r++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;

    if (r < 14) {
      for (let c = 0; c < 4; c++) {
        const i = c * 4;
        const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
        s[i] = xtime(a0) ^ xtime(a1) ^ a1 ^ a2 ^ a3;
        s[i + 1] = a0 ^ xtime(a1) ^ xtime(a2) ^ a2 ^ a3;
        s[i + 2] = a0 ^ a1 ^ xtime(a2) ^ xtime(a3) ^ a3;
        s[i + 3] = xtime(a0) ^ a0 ^ a1 ^ a2 ^ xtime(a3);
      }
    }
    addRoundKey(s, rk, r);
  }
  return s;
}

function decryptBlock(block: Uint8Array, rk: Uint8Array): Uint8Array {
  const s = new Uint8Array(block);
  addRoundKey(s, rk, 14);

  for (let r = 13; r >= 0; r--) {
    let t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;

    for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
    addRoundKey(s, rk, r);

    if (r > 0) {
      for (let c = 0; c < 4; c++) {
        const i = c * 4;
        const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
        s[i] = gfMul(a0, 14) ^ gfMul(a1, 11) ^ gfMul(a2, 13) ^ gfMul(a3, 9);
        s[i + 1] = gfMul(a0, 9) ^ gfMul(a1, 14) ^ gfMul(a2, 11) ^ gfMul(a3, 13);
        s[i + 2] = gfMul(a0, 13) ^ gfMul(a1, 9) ^ gfMul(a2, 14) ^ gfMul(a3, 11);
        s[i + 3] = gfMul(a0, 11) ^ gfMul(a1, 13) ^ gfMul(a2, 9) ^ gfMul(a3, 14);
      }
    }
  }
  return s;
}

export function encryptString(plainText: string, masterKeyHex: string): string {
  const keyBytes = hexToBytes(masterKeyHex);
  const aesKey = keyBytes.slice(0, 32);
  const hmacKey = keyBytes.slice(32, 64);

  const iv = Crypto.getRandomBytes(16);
  const raw = utf8ToBytes(plainText);
  const padVal = 16 - (raw.length % 16);
  const padded = new Uint8Array(raw.length + padVal);
  padded.set(raw);
  padded.fill(padVal, raw.length);

  const rk = expandKey256(aesKey);
  const cipher = new Uint8Array(padded.length);
  let prev = iv;

  for (let i = 0; i < padded.length; i += 16) {
    const block = new Uint8Array(16);
    for (let j = 0; j < 16; j++) block[j] = padded[i + j] ^ prev[j];
    const enc = encryptBlock(block, rk);
    cipher.set(enc, i);
    prev = enc;
  }

  const mac = hmacSha256(hmacKey, concatBytes(iv, cipher));
  return `${bytesToHex(iv)}:${bytesToHex(cipher)}:${bytesToHex(mac)}`;
}

export function decryptString(payload: string, masterKeyHex: string): string {
  const [ivHex, cipherHex, macHex] = payload.split(':');
  if (!ivHex || !cipherHex || !macHex) throw new Error('Formato inválido');

  const keyBytes = hexToBytes(masterKeyHex);
  const aesKey = keyBytes.slice(0, 32);
  const hmacKey = keyBytes.slice(32, 64);

  const iv = hexToBytes(ivHex);
  const cipher = hexToBytes(cipherHex);
  const mac = hexToBytes(macHex);

  const expectedMac = hmacSha256(hmacKey, concatBytes(iv, cipher));
  if (!constantTimeEqual(mac, expectedMac)) {
    throw new Error('Falha de integridade HMAC: chave incorreta ou dado adulterado.');
  }

  const rk = expandKey256(aesKey);
  const padded = new Uint8Array(cipher.length);
  let prev = iv;

  for (let i = 0; i < cipher.length; i += 16) {
    const block = cipher.slice(i, i + 16);
    const dec = decryptBlock(block, rk);
    for (let j = 0; j < 16; j++) padded[i + j] = dec[j] ^ prev[j];
    prev = block;
  }

  const padVal = padded[padded.length - 1];
  if (padVal < 1 || padVal > 16) throw new Error('Padding PKCS#7 inválido');
  return bytesToUtf8(padded.slice(0, padded.length - padVal));
}

export function generateStrongPassword(length = 20): string {
  const charset =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{}';
  const random = Crypto.getRandomBytes(length);
  let password = '';
  for (let i = 0; i < length; i++) {
    password += charset[random[i] % charset.length];
  }
  return password;
}
