import { describe, it, expect } from 'vitest';
import {
  cmToInches,
  inchesToCm,
  cmToFeetInches,
  feetInchesToCm,
  kgToLb,
  lbToKg,
  describeHeight,
  describeWeight,
} from '../../src/shared/utils/measurements.js';

describe('measurement conversions', () => {
  it('converts cm <-> inches', () => {
    expect(cmToInches(2.54)).toBe(1);
    expect(cmToInches(180)).toBeCloseTo(70.9, 1);
    expect(inchesToCm(1)).toBe(2.54);
  });

  it('converts cm -> feet/inches', () => {
    expect(cmToFeetInches(180)).toEqual({ feet: 5, inches: 10.9 });
    expect(cmToFeetInches(30.48)).toEqual({ feet: 1, inches: 0 });
  });

  it('round-trips feet/inches -> cm', () => {
    expect(feetInchesToCm(6, 0)).toBeCloseTo(182.88, 1);
  });

  it('converts kg <-> lb', () => {
    expect(kgToLb(100)).toBeCloseTo(220.5, 1);
    expect(lbToKg(220.46)).toBeCloseTo(100, 1);
  });

  it('describes height and weight for display', () => {
    expect(describeHeight(180)).toMatchObject({ cm: 180, feet: 5 });
    expect(describeWeight(75)).toMatchObject({ kg: 75, lb: expect.any(Number) });
  });
});
