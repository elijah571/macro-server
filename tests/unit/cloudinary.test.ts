import { describe, expect, it } from 'vitest';
import { signCloudinaryParams } from '../../src/modules/uploads/uploads.routes.js';

describe('Cloudinary signature', () => {
  it('signs sorted upload parameters with the API secret', () => {
    expect(signCloudinaryParams({ timestamp: '1315060510', folder: 'macro/meal-images' }, 'mysecret'))
      .toBe('46bb910766071ceef811bc65886bbb524f4c697f');
  });

  it('omits empty parameters', () => {
    expect(signCloudinaryParams({ timestamp: '1315060510', folder: '', eager: '' }, 'mysecret'))
      .toBe(signCloudinaryParams({ timestamp: '1315060510' }, 'mysecret'));
  });
});
