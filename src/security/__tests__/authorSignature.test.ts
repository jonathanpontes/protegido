import { getBuildWatermark, AUTHOR_METADATA } from '../authorSignature';

describe('Author Signature & Watermark', () => {
  test('AUTHOR_METADATA contains correct author and app details', () => {
    expect(AUTHOR_METADATA.appName).toBe('Cofre Offline');
    expect(AUTHOR_METADATA.author).toBe('Jonathan Roberto');
    expect(AUTHOR_METADATA.packageId).toBe('com.jonathanpontes.cofreoffline');
  });

  test('getBuildWatermark returns formatted watermark string starting with ID:', () => {
    const watermark = getBuildWatermark();
    expect(watermark).toMatch(/^ID:[A-F0-9]{12}$/);
  });
});
