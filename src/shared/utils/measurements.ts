/**
 * Measurement conversions between metric (canonical storage) and imperial (§6).
 *
 * The database always stores canonical metric values (heightCm, weightKg). These
 * helpers derive imperial equivalents for display and convert imperial input to
 * metric for storage, so the backend remains the single source of truth and the
 * client never has to trust its own conversions.
 */
const CM_PER_INCH = 2.54;
const INCHES_PER_FOOT = 12;
const LB_PER_KG = 2.2046226218;

/** Rounds to `digits` decimal places, avoiding binary float noise. */
export function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function cmToInches(cm: number): number {
  return round(cm / CM_PER_INCH);
}

export function inchesToCm(inches: number): number {
  return round(inches * CM_PER_INCH, 2);
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = cm / CM_PER_INCH;
  const feet = Math.floor(totalInches / INCHES_PER_FOOT);
  const inches = round(totalInches - feet * INCHES_PER_FOOT);
  return { feet, inches };
}

export function feetInchesToCm(feet: number, inches: number): number {
  return inchesToCm(feet * INCHES_PER_FOOT + inches);
}

export function kgToLb(kg: number): number {
  return round(kg * LB_PER_KG);
}

export function lbToKg(lb: number): number {
  return round(lb / LB_PER_KG, 2);
}

export interface HeightView {
  cm: number;
  inches: number;
  feet: number;
  feetInches: number;
}

export interface WeightView {
  kg: number;
  lb: number;
}

export function describeHeight(cm: number): HeightView {
  const { feet, inches } = cmToFeetInches(cm);
  return { cm: round(cm, 1), inches: cmToInches(cm), feet, feetInches: inches };
}

export function describeWeight(kg: number): WeightView {
  return { kg: round(kg, 1), lb: kgToLb(kg) };
}
