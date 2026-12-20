import { describe, it, expect } from 'vitest';
import {
  calculateBmr,
  calculateTdee,
  calculateCalorieTarget,
  calculateMacros,
  calculateTargets,
  calculateBmi,
  bmiCategory,
} from '../../src/modules/nutrition/nutrition.formulas.js';

describe('nutrition formulas', () => {
  it('computes Mifflin-St Jeor BMR for a known case', () => {
    // 80kg, 180cm, 30y male → 10*80 + 6.25*180 - 5*30 + 5 = 1780
    expect(calculateBmr({ weightKg: 80, heightCm: 180, age: 30, gender: 'male' })).toBe(1780);
    // female offset -161 → 1614
    expect(calculateBmr({ weightKg: 80, heightCm: 180, age: 30, gender: 'female' })).toBe(1614);
    // non-binary uses the average offset (-78) → 1697
    expect(calculateBmr({ weightKg: 80, heightCm: 180, age: 30, gender: 'non_binary' })).toBe(1697);
  });

  it('applies activity multipliers for TDEE', () => {
    expect(calculateTdee(1780, 'sedentary')).toBe(2136);
    expect(calculateTdee(1780, 'moderate')).toBe(2759);
  });

  it('adjusts calories by goal and clamps to safe bounds', () => {
    expect(calculateCalorieTarget(2500, 'lose')).toBe(2000);
    expect(calculateCalorieTarget(2500, 'maintain')).toBe(2500);
    expect(calculateCalorieTarget(2500, 'gain')).toBe(2800);
    expect(calculateCalorieTarget(1000, 'lose')).toBe(1200); // floor
  });

  it('splits macros that reconcile with calories', () => {
    const m = calculateMacros(2000, 80, 'maintain');
    expect(m.proteinG).toBe(144); // 80 * 1.8
    expect(m.fatG).toBe(56); // 2000*0.25/9
    expect(m.fiberG).toBe(28); // 14 per 1000 kcal
    expect(m.carbsG).toBeGreaterThan(0);
  });

  it('produces a coherent full target set', () => {
    const t = calculateTargets({
      weightKg: 80,
      heightCm: 180,
      age: 30,
      gender: 'male',
      activityLevel: 'moderate',
      fitnessGoal: 'maintain',
    });
    expect(t.bmr).toBe(1780);
    expect(t.calories).toBe(t.tdee);
    expect(t.macros.proteinG).toBeGreaterThan(0);
  });

  it('computes BMI and category', () => {
    expect(calculateBmi(80, 180)).toBe(24.7);
    expect(bmiCategory(24.7)).toBe('normal');
    expect(bmiCategory(31)).toBe('obese');
  });
});
