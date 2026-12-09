import * as crypto from 'crypto';

export function getRandomBytes(length: number): Uint8Array {
  return new Uint8Array(crypto.randomBytes(length));
}

export function getRandomBytesAsync(length: number): Promise<Uint8Array> {
  return Promise.resolve(getRandomBytes(length));
}
