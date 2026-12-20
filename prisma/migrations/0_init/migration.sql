-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "public"."audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."diary_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "meal_id" UUID,
    "eaten_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "meal_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diary_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."favorite_meals" (
    "user_id" UUID NOT NULL,
    "meal_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorite_meals_pkey" PRIMARY KEY ("user_id","meal_id")
);

-- CreateTable
CREATE TABLE "public"."meal_search_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "query" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_search_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."meals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "calories" DECIMAL(8,2) NOT NULL,
    "protein" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "carbs" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "fat" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "image" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL,
    "fiber" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "sugar" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "sodium_mg" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "serving_size" DECIMAL(8,2) NOT NULL DEFAULT 100,
    "serving_unit" TEXT NOT NULL DEFAULT 'g',
    "brand" TEXT,
    "barcode" TEXT,
    "ingredients" JSONB NOT NULL DEFAULT '[]',
    "instructions" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "device_name" TEXT NOT NULL DEFAULT 'Unknown device',
    "user_agent" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user',
    "daily_calorie_goal" INTEGER NOT NULL DEFAULT 2000,
    "protein_goal_g" DECIMAL(7,2),
    "carbs_goal_g" DECIMAL(7,2),
    "fat_goal_g" DECIMAL(7,2),
    "fiber_goal_g" DECIMAL(7,2),
    "water_goal_ml" INTEGER NOT NULL DEFAULT 2000,
    "date_of_birth" DATE,
    "gender" TEXT,
    "height_cm" DECIMAL(5,2),
    "weight_kg" DECIMAL(6,2),
    "activity_level" TEXT,
    "fitness_goal" TEXT,
    "unit_system" TEXT NOT NULL DEFAULT 'metric',
    "dietary_preferences" JSONB NOT NULL DEFAULT '[]',
    "food_allergies" JSONB NOT NULL DEFAULT '[]',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "preferred_language" TEXT NOT NULL DEFAULT 'en',
    "email_verified_at" TIMESTAMPTZ(6),
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "deactivated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."water_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "log_date" DATE NOT NULL,
    "amount_ml" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "water_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."weight_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "weight_kg" DECIMAL(6,2) NOT NULL,
    "measured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "weight_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "diary_user_time_idx" ON "public"."diary_entries"("user_id" ASC, "eaten_at" DESC);

-- CreateIndex
CREATE INDEX "search_user_created_idx" ON "public"."meal_search_history"("user_id" ASC, "created_at" DESC);

-- CreateIndex
CREATE INDEX "meals_category_idx" ON "public"."meals"("category" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "public"."refresh_tokens"("token_hash" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "public"."users"("email" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "water_logs_user_id_log_date_key" ON "public"."water_logs"("user_id" ASC, "log_date" ASC);

-- CreateIndex
CREATE INDEX "weight_user_time_idx" ON "public"."weight_logs"("user_id" ASC, "measured_at" DESC);

-- AddForeignKey
ALTER TABLE "public"."audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."diary_entries" ADD CONSTRAINT "diary_entries_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "public"."meals"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."diary_entries" ADD CONSTRAINT "diary_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."favorite_meals" ADD CONSTRAINT "favorite_meals_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "public"."meals"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."favorite_meals" ADD CONSTRAINT "favorite_meals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."meal_search_history" ADD CONSTRAINT "meal_search_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."water_logs" ADD CONSTRAINT "water_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."weight_logs" ADD CONSTRAINT "weight_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;


-- ---------------------------------------------------------------------------
-- The following objects are not expressible in the Prisma schema and are
-- preserved here so a fresh `prisma migrate deploy` reproduces the database
-- exactly (CHECK constraints, full-text GIN index, partial-unique index,
-- pgcrypto extension). They mirror the adopted baseline schema.
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- CHECK constraints: users
ALTER TABLE "public"."users" ADD CONSTRAINT "users_daily_calorie_goal_check" CHECK ("daily_calorie_goal" >= 500 AND "daily_calorie_goal" <= 10000);
ALTER TABLE "public"."users" ADD CONSTRAINT "users_water_goal_ml_check" CHECK ("water_goal_ml" >= 250 AND "water_goal_ml" <= 10000);
ALTER TABLE "public"."users" ADD CONSTRAINT "users_role_check" CHECK ("role" = ANY (ARRAY['user','admin']));
ALTER TABLE "public"."users" ADD CONSTRAINT "users_gender_check" CHECK ("gender" = ANY (ARRAY['female','male','non_binary','prefer_not_to_say']));
ALTER TABLE "public"."users" ADD CONSTRAINT "users_fitness_goal_check" CHECK ("fitness_goal" = ANY (ARRAY['lose','maintain','gain']));
ALTER TABLE "public"."users" ADD CONSTRAINT "users_unit_system_check" CHECK ("unit_system" = ANY (ARRAY['metric','imperial']));

-- CHECK constraints: meals
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_calories_check" CHECK ("calories" > 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_protein_check" CHECK ("protein" >= 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_carbs_check" CHECK ("carbs" >= 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_fat_check" CHECK ("fat" >= 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_fiber_check" CHECK ("fiber" >= 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_sugar_check" CHECK ("sugar" >= 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_sodium_mg_check" CHECK ("sodium_mg" >= 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_serving_size_check" CHECK ("serving_size" > 0);
ALTER TABLE "public"."meals" ADD CONSTRAINT "meals_category_check" CHECK ("category" = ANY (ARRAY['Breakfast','Lunch','Dinner','Snacks']));

-- CHECK constraints: water_logs, weight_logs
ALTER TABLE "public"."water_logs" ADD CONSTRAINT "water_logs_amount_ml_check" CHECK ("amount_ml" >= 0);
ALTER TABLE "public"."weight_logs" ADD CONSTRAINT "weight_logs_weight_kg_check" CHECK ("weight_kg" >= 1 AND "weight_kg" <= 500);

-- Full-text search (GIN) over meal name + description
CREATE INDEX IF NOT EXISTS "meals_name_idx" ON "public"."meals" USING gin (to_tsvector('simple', ("name" || ' ' || "description")));

-- Barcode is unique only when present
CREATE UNIQUE INDEX IF NOT EXISTS "meals_barcode_unique_idx" ON "public"."meals" ("barcode") WHERE ("barcode" IS NOT NULL);
