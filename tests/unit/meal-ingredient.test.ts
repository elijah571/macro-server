import { describe, it, expect } from 'vitest';
import { parseMealIngredient } from '../../src/modules/meal-planning/meal-planning.service.js';

describe('parseMealIngredient', () => {
  it('parses a simple fraction with a unit: "1/2 cup milk"', () => {
    expect(parseMealIngredient('1/2 cup milk')).toEqual({ name: 'milk', unit: 'cup', amount: 0.5 });
  });

  it('parses a decimal quantity with a unit: "1.5 kg rice"', () => {
    expect(parseMealIngredient('1.5 kg rice')).toEqual({ name: 'rice', unit: 'kg', amount: 1.5 });
  });

  it('parses a bare ingredient with no quantity: "salt"', () => {
    expect(parseMealIngredient('salt')).toEqual({ name: 'salt', unit: '', amount: 1 });
  });

  it('parses a count with a non-unit noun: "2 slices bread"', () => {
    expect(parseMealIngredient('2 slices bread')).toEqual({ name: 'slices bread', unit: '', amount: 2 });
  });

  it('parses a mixed number: "1 1/2 cups flour"', () => {
    // "cups" is a known unit; the mixed number resolves to 1.5.
    expect(parseMealIngredient('1 1/2 cups flour')).toEqual({ name: 'flour', unit: 'cup', amount: 1.5 });
  });

  it('keeps the quantity glued to the unit: "50g rolled oats"', () => {
    expect(parseMealIngredient('50g rolled oats')).toEqual({ name: 'rolled oats', unit: 'g', amount: 50 });
  });
});
