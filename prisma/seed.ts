import { PrismaClient } from '@prisma/client';
import 'dotenv/config';
import { z } from 'zod';
import { hashPassword } from '../src/shared/security/password.js';

/**
 * Idempotent seed: global (owner-less, public) meals available to every user.
 *
 * Each seed meal has a STABLE UUID so re-running `db:seed` upserts rather than
 * duplicating. Owner-less meals (ownerId = null) are the shared food catalog;
 * user-created meals get an ownerId in later phases.
 */
const prisma = new PrismaClient();

const adminEnvSchema = z.object({
  ADMIN_NAME: z.preprocess((value) => value === '' ? undefined : value, z.string().trim().min(1).optional()),
  ADMIN_EMAIL: z.preprocess(
    (value) => value === '' ? undefined : value,
    z.string().trim().email().transform((value) => value.toLowerCase()).optional(),
  ),
  ADMIN_PASSWORD: z.preprocess((value) => value === '' ? undefined : value, z.string().min(12).optional()),
}).superRefine((value, ctx) => {
  const provided = Object.values(value).filter((entry) => entry !== undefined).length;
  if (provided !== 0 && provided !== 3) {
    ctx.addIssue({ code: 'custom', message: 'Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD together.' });
  }
});

interface SeedMeal {
  id: string;
  name: string;
  description: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodiumMg: number;
  image: string;
  category: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks';
  ingredients: string[];
  instructions: string[];
}

const SEED_MEALS: SeedMeal[] = [
  {
    id: '11111111-1111-4111-8111-000000000001',
    name: 'Oatmeal with Berries',
    description: 'Rolled oats topped with mixed berries and honey',
    calories: 320, protein: 10, carbs: 58, fat: 6, fiber: 8, sugar: 18, sodiumMg: 120,
    image: 'https://images.unsplash.com/photo-1517673132405-a56a62b18caf?auto=format&fit=crop&w=1200&q=80',
    category: 'Breakfast',
    ingredients: ['50g rolled oats', '200ml milk', '80g mixed berries', '1 tsp honey'],
    instructions: ['Simmer oats in milk for 5 minutes', 'Top with berries and honey'],
  },
  {
    id: '11111111-1111-4111-8111-000000000002',
    name: 'Scrambled Eggs on Toast',
    description: 'Two eggs scrambled with wholegrain toast',
    calories: 340, protein: 20, carbs: 26, fat: 17, fiber: 4, sugar: 3, sodiumMg: 480,
    image: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=1200&q=80',
    category: 'Breakfast',
    ingredients: ['2 eggs', '2 slices wholegrain bread', '10g butter'],
    instructions: ['Whisk and scramble eggs', 'Toast bread and serve'],
  },
  {
    id: '11111111-1111-4111-8111-000000000003',
    name: 'Grilled Chicken Salad',
    description: 'Mixed greens with grilled chicken breast and vinaigrette',
    calories: 410, protein: 38, carbs: 14, fat: 22, fiber: 5, sugar: 6, sodiumMg: 520,
    image: 'https://images.unsplash.com/photo-1790973690793-f1bc49241dee?auto=format&fit=crop&w=1200&q=80',
    category: 'Lunch',
    ingredients: ['150g chicken breast', '100g mixed greens', '1 tbsp olive oil', 'Lemon juice'],
    instructions: ['Grill chicken', 'Toss greens with dressing', 'Slice chicken over salad'],
  },
  {
    id: '11111111-1111-4111-8111-000000000004',
    name: 'Turkey Wrap',
    description: 'Wholewheat wrap with turkey, lettuce and hummus',
    calories: 450, protein: 30, carbs: 44, fat: 16, fiber: 6, sugar: 5, sodiumMg: 760,
    image: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=1200&q=80',
    category: 'Lunch',
    ingredients: ['1 wholewheat tortilla', '120g turkey breast', '30g hummus', 'Lettuce'],
    instructions: ['Spread hummus on wrap', 'Add turkey and lettuce', 'Roll and slice'],
  },
  {
    id: '11111111-1111-4111-8111-000000000005',
    name: 'Salmon with Quinoa',
    description: 'Baked salmon fillet with quinoa and steamed broccoli',
    calories: 560, protein: 42, carbs: 38, fat: 26, fiber: 7, sugar: 4, sodiumMg: 410,
    image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=80',
    category: 'Dinner',
    ingredients: ['180g salmon fillet', '80g quinoa', '100g broccoli', '1 tsp olive oil'],
    instructions: ['Bake salmon at 200C for 15 min', 'Cook quinoa', 'Steam broccoli and plate'],
  },
  {
    id: '11111111-1111-4111-8111-000000000006',
    name: 'Beef Stir-Fry',
    description: 'Lean beef strips with mixed vegetables and rice',
    calories: 620, protein: 40, carbs: 62, fat: 20, fiber: 6, sugar: 9, sodiumMg: 890,
    image: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=1200&q=80',
    category: 'Dinner',
    ingredients: ['150g lean beef', '150g mixed vegetables', '120g cooked rice', 'Soy sauce'],
    instructions: ['Sear beef', 'Stir-fry vegetables', 'Combine with rice and sauce'],
  },
  {
    id: '11111111-1111-4111-8111-000000000007',
    name: 'Greek Yogurt & Almonds',
    description: 'Plain Greek yogurt with a handful of almonds',
    calories: 220, protein: 18, carbs: 12, fat: 11, fiber: 3, sugar: 8, sodiumMg: 70,
    image: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=1200&q=80',
    category: 'Snacks',
    ingredients: ['170g Greek yogurt', '20g almonds'],
    instructions: ['Combine and serve'],
  },
  {
    id: '11111111-1111-4111-8111-000000000008',
    name: 'Apple with Peanut Butter',
    description: 'Sliced apple with natural peanut butter',
    calories: 260, protein: 7, carbs: 30, fat: 14, fiber: 6, sugar: 20, sodiumMg: 110,
    image: 'https://images.unsplash.com/photo-1568702846914-96b305d2aaeb?auto=format&fit=crop&w=1200&q=80',
    category: 'Snacks',
    ingredients: ['1 apple', '20g peanut butter'],
    instructions: ['Slice apple', 'Serve with peanut butter'],
  },
];

async function main(): Promise<void> {
  for (const meal of SEED_MEALS) {
    const { id, ingredients, instructions, ...rest } = meal;
    await prisma.meal.upsert({
      where: { id },
      create: { id, ownerId: null, ingredients, instructions, ...rest },
      update: { image: meal.image, ingredients, instructions, ...rest },
    });
  }
  const count = await prisma.meal.count({ where: { ownerId: null } });
  // eslint-disable-next-line no-console
  console.log(`Seed complete: ${count} global meals present.`);

  const admin = adminEnvSchema.parse({
    ADMIN_NAME: process.env.ADMIN_NAME,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  });

  if (admin.ADMIN_NAME && admin.ADMIN_EMAIL && admin.ADMIN_PASSWORD) {
    const existing = await prisma.user.findUnique({ where: { email: admin.ADMIN_EMAIL } });
    await prisma.user.upsert({
      where: { email: admin.ADMIN_EMAIL },
      create: {
        name: admin.ADMIN_NAME,
        email: admin.ADMIN_EMAIL,
        passwordHash: await hashPassword(admin.ADMIN_PASSWORD),
        role: 'admin',
        emailVerifiedAt: new Date(),
      },
      // Preserve an existing account's password and profile on repeat runs.
      update: { role: 'admin' },
    });
    console.log(`Seed admin ${existing ? 'ensured' : 'created'}: ${admin.ADMIN_EMAIL}`);
  } else {
    console.log('Admin seed skipped: ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD are unset.');
  }
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
