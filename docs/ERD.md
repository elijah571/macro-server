# Entity relationship diagram

This diagram is built from the Prisma data model in
[`prisma/schema.prisma`](../prisma/schema.prisma) and the SQL in
[`prisma/migrations`](../prisma/migrations). The schema has **16 models**, all of
which appear below.

Keys are marked `PK` (primary key), `FK` (foreign key), and `UK` (unique). A
nullable foreign key is noted in its comment. Field types use Prisma names
(`uuid`, `string`, `int`, `decimal`, `date`, `datetime`, `json`, `boolean`).
Only the main fields are listed; see the schema for the full column set.

```mermaid
erDiagram
    User {
        uuid id PK
        string email UK
        string passwordHash
        string name
        string role "user or admin"
        int dailyCalorieGoal
        int waterGoalMl
        decimal heightCm "nullable"
        decimal weightKg "nullable"
        string gender "nullable"
        string activityLevel "nullable"
        string fitnessGoal "nullable"
        datetime emailVerifiedAt "nullable"
        int failedLoginCount
        datetime lockedUntil "nullable"
        datetime deactivatedAt "nullable"
        datetime createdAt
    }
    Meal {
        uuid id PK
        uuid ownerId FK "nullable for global meals"
        string name
        decimal calories
        decimal protein
        decimal carbs
        decimal fat
        string category "Breakfast Lunch Dinner Snacks"
        string barcode "nullable, unique when set"
        json ingredients
        json instructions
        datetime createdAt
    }
    DiaryEntry {
        uuid id PK
        uuid userId FK
        uuid mealId FK "nullable"
        datetime eatenAt
        json mealSnapshot
        datetime createdAt
    }
    WaterLog {
        uuid id PK
        uuid userId FK
        date logDate
        int amountMl
        datetime updatedAt
    }
    WeightLog {
        uuid id PK
        uuid userId FK
        decimal weightKg
        datetime measuredAt
        string note "nullable"
    }
    RefreshToken {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        string deviceName
        datetime expiresAt
        datetime revokedAt "nullable"
        datetime createdAt
    }
    FavoriteMeal {
        uuid userId PK, FK
        uuid mealId PK, FK
        datetime createdAt
    }
    MealSearchHistory {
        uuid id PK
        uuid userId FK
        string query
        datetime createdAt
    }
    AuditLog {
        uuid id PK
        uuid actorId FK "nullable"
        string action
        string targetType
        string targetId "nullable"
        json metadata
        datetime createdAt
    }
    Recipe {
        uuid id PK
        uuid ownerId FK
        string name
        string category "nullable"
        int servings
        boolean isPublic
        datetime createdAt
        datetime updatedAt
    }
    RecipeIngredient {
        uuid id PK
        uuid recipeId FK
        string name
        decimal amount
        string unit
        decimal calories
        int position
    }
    MealPlan {
        uuid id PK
        uuid ownerId FK
        string name
        date startDate
        datetime createdAt
        datetime updatedAt
    }
    MealPlanEntry {
        uuid id PK
        uuid mealPlanId FK
        uuid recipeId FK "nullable"
        uuid mealId FK "nullable"
        date date
        string category
        decimal servings
    }
    Device {
        uuid id PK
        uuid userId FK
        string pushToken UK
        string platform
        string deviceName "nullable"
        datetime lastSeenAt
    }
    Notification {
        uuid id PK
        uuid userId FK
        string type
        string title
        string body
        datetime scheduledFor "nullable"
        datetime readAt "nullable"
        json metadata
        datetime createdAt
    }
    NotificationPreference {
        uuid userId PK, FK
        boolean mealReminders
        boolean waterReminders
        boolean weightReminders
        string breakfastTime
        string lunchTime
        string dinnerTime
        string waterTime
        string weightTime
    }

    User ||--o{ Meal : owns
    User ||--o{ DiaryEntry : records
    Meal o|--o{ DiaryEntry : referenced_by
    User ||--o{ WaterLog : records
    User ||--o{ WeightLog : records
    User ||--o{ RefreshToken : authenticates_with
    User ||--o{ FavoriteMeal : favorites
    Meal ||--o{ FavoriteMeal : favorited_by
    User ||--o{ MealSearchHistory : searches
    User o|--o{ AuditLog : acts_in
    User ||--o{ Recipe : creates
    Recipe ||--o{ RecipeIngredient : contains
    User ||--o{ MealPlan : owns
    MealPlan ||--o{ MealPlanEntry : contains
    Recipe o|--o{ MealPlanEntry : planned_as
    Meal o|--o{ MealPlanEntry : planned_as
    User ||--o{ Device : registers
    User ||--o{ Notification : receives
    User ||--o| NotificationPreference : configures
```

Notes:

- `FavoriteMeal` has a composite primary key (`userId`, `mealId`).
- `NotificationPreference.userId` is both the primary key and a foreign key, so
  preferences are one-to-one with a user.
- A `MealPlanEntry` can point to a meal, a recipe, or neither; the database does
  not force an either/or rule. The service layer validates the input.
- Daily, weekly, and monthly analytics are computed from the diary, water, and
  weight tables. They are not stored as their own tables.

## Models: purpose and delete behaviour

| Model | Purpose | Delete behaviour |
| --- | --- | --- |
| User | Account, profile, goals, and lockout state. | Root record. Deleting a user cascades to its meals, diary entries, water logs, weight logs, refresh tokens, favorites, search history, recipes, meal plans, devices, notifications, and preference. Audit logs are kept with `actorId` set to null. |
| Meal | Food item in the catalog. Global when `ownerId` is null, otherwise a user's custom meal. | Deleting the owner cascades to the meal. Deleting a meal cascades its favorites, sets `DiaryEntry.mealId` to null (history stays via the snapshot), and sets `MealPlanEntry.mealId` to null. |
| DiaryEntry | One logged meal for a user, with a snapshot of the meal at log time. | Deleted when its user is deleted. If the linked meal is deleted, `mealId` is set to null; the `mealSnapshot` keeps the logged values. |
| WaterLog | One hydration total per user per local day (unique). | Deleted when its user is deleted. |
| WeightLog | A weight measurement for a user. | Deleted when its user is deleted. |
| RefreshToken | A hashed, rotating refresh token for one session. | Deleted when its user is deleted. |
| FavoriteMeal | Join row marking a meal as a user's favorite. | Deleted when either the user or the meal is deleted. |
| MealSearchHistory | A user's past meal search queries. | Deleted when its user is deleted. |
| AuditLog | Record of a sensitive action for review. | Kept when the actor is deleted; `actorId` is set to null. |
| Recipe | A user's recipe with ingredients and servings. | Deleted when its owner is deleted. Deleting a recipe cascades its ingredients and sets `MealPlanEntry.recipeId` to null. |
| RecipeIngredient | One ingredient line of a recipe, with nutrition. | Deleted when its recipe is deleted. |
| MealPlan | A named meal plan starting on a date. | Deleted when its owner is deleted. Deleting a plan cascades its entries. |
| MealPlanEntry | A planned meal or recipe on a date within a plan. | Deleted when its plan is deleted. If the linked recipe or meal is deleted, that id is set to null. |
| Device | A registered push device for a user. | Deleted when its user is deleted. |
| Notification | A stored notification for a user. | Deleted when its user is deleted. |
| NotificationPreference | One row of reminder settings per user. | Deleted when its user is deleted. |

## CHECK constraints

These live in the database (migration SQL), not in the Prisma schema.

| Table | Constraint | Rule |
| --- | --- | --- |
| users | `users_daily_calorie_goal_check` | `daily_calorie_goal` between 500 and 10000 |
| users | `users_water_goal_ml_check` | `water_goal_ml` between 250 and 10000 |
| users | `users_role_check` | `role` in `user`, `admin` |
| users | `users_gender_check` | `gender` in `female`, `male`, `non_binary`, `prefer_not_to_say` |
| users | `users_fitness_goal_check` | `fitness_goal` in `lose`, `maintain`, `gain` |
| users | `users_unit_system_check` | `unit_system` in `metric`, `imperial` |
| meals | `meals_calories_check` | `calories` greater than 0 |
| meals | `meals_protein_check` / `meals_carbs_check` / `meals_fat_check` | each greater than or equal to 0 |
| meals | `meals_fiber_check` / `meals_sugar_check` / `meals_sodium_mg_check` | each greater than or equal to 0 |
| meals | `meals_serving_size_check` | `serving_size` greater than 0 |
| meals | `meals_category_check` | `category` in `Breakfast`, `Lunch`, `Dinner`, `Snacks` |
| water_logs | `water_logs_amount_ml_check` | `amount_ml` greater than or equal to 0 |
| weight_logs | `weight_logs_weight_kg_check` | `weight_kg` between 1 and 500 |

## Special indexes

| Table | Index | Type and purpose |
| --- | --- | --- |
| meals | `meals_name_idx` | GIN full-text index on `to_tsvector('simple', name || ' ' || description)` for meal search |
| meals | `meals_barcode_unique_idx` | Partial unique index on `barcode` where `barcode` is not null |
| meals | `meals_category_idx` | B-tree index on `category` |
| diary_entries | `diary_user_time_idx` | Composite index on `(user_id, eaten_at DESC)` for day and history queries |
| weight_logs | `weight_user_time_idx` | Composite index on `(user_id, measured_at DESC)` |
| meal_search_history | `search_user_created_idx` | Composite index on `(user_id, created_at DESC)` |
| water_logs | `water_logs_user_id_log_date_key` | Unique index on `(user_id, log_date)` (one row per user per day) |
| notifications | `notifications_user_id_created_at_idx` | Composite index on `(user_id, created_at DESC)` |
| notifications | `notifications_user_id_type_scheduled_for_key` | Unique index on `(user_id, type, scheduled_for)`; rows with a null `scheduled_for` are not de-duplicated (standard Postgres null handling), which keeps scheduled reminders idempotent |
| recipes | `recipes_owner_id_idx`, `recipes_is_public_idx` | B-tree indexes on `owner_id` and `is_public` |
| recipe_ingredients | `recipe_ingredients_recipe_id_idx` | B-tree index on `recipe_id` |
| meal_plans | `meal_plans_owner_id_idx` | B-tree index on `owner_id` |
| meal_plan_entries | `meal_plan_entries_meal_plan_id_date_idx` | Composite index on `(meal_plan_id, date)` |
| devices | `devices_push_token_key` | Unique index on `push_token` |
| devices | `devices_user_id_idx` | B-tree index on `user_id` |
| users | `users_email_key` | Unique index on `email` |
| refresh_tokens | `refresh_tokens_token_hash_key` | Unique index on `token_hash` |
