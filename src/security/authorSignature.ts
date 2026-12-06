import { sha256, bytesToHex } from './cryptoEngine';

export const AUTHOR_METADATA = Object.freeze({
  appName: 'Cofre Offline',
  packageId: 'com.jonathanpontes.cofreoffline',
  author: 'Jonathan Roberto',
  repository: 'github.com/jonathanpontes/protegido',
  copyright: '© 2026 Jonathan Roberto',
});

export function getBuildWatermark(): string {
  const raw = `${AUTHOR_METADATA.author}|${AUTHOR_METADATA.packageId}|${AUTHOR_METADATA.repository}`;
  const digest = bytesToHex(sha256(new TextEncoder().encode(raw)));
  return `ID:${digest.slice(0, 12).toUpperCase()}`;
}
