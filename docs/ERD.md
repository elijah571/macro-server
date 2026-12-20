# Entity relationship diagram

This diagram follows the Prisma data model in [`prisma/schema.prisma`](../prisma/schema.prisma). Primary keys are marked `PK`, foreign keys `FK`, and nullable foreign keys `FK?`. `Meal.ownerId` may be null for globally seeded catalog meals. A meal plan entry can point to a meal, a recipe, or both; the database does not enforce an either/or constraint.

```mermaid
erDiagram
    User {
        uuid id PK
        string email UK
        string passwordHash
        string name
        string role
        int dailyCalorieGoal
        int waterGoalMl
        datetime emailVerifiedAt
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
        string category
        string barcode
        json ingredients
    }
    DiaryEntry {
        uuid id PK
        uuid userId FK
        uuid mealId FK "nullable"
        datetime eatenAt
        json mealSnapshot
    }
    WaterLog {
        uuid id PK
        uuid userId FK
        date logDate
        int amountMl
    }
    WeightLog {
        uuid id PK
        uuid userId FK
        decimal weightKg
        datetime measuredAt
    }
    RefreshToken {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        datetime expiresAt
        datetime revokedAt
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
        string targetId
        json metadata
    }
    Recipe {
        uuid id PK
        uuid ownerId FK
        string name
        int servings
        boolean isPublic
    }
    RecipeIngredient {
        uuid id PK
        uuid recipeId FK
        string name
        decimal amount
        string unit
        decimal calories
    }
    MealPlan {
        uuid id PK
        uuid ownerId FK
        string name
        date startDate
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
    }
    Notification {
        uuid id PK
        uuid userId FK
        string type
        string title
        datetime scheduledFor
        datetime readAt
        json metadata
    }
    NotificationPreference {
        uuid userId PK, FK
        boolean mealReminders
        boolean waterReminders
        boolean weightReminders
        string breakfastTime
        string lunchTime
        string dinnerTime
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

`UK` denotes a unique constraint. `FavoriteMeal` uses a composite primary key (`userId`, `mealId`); `NotificationPreference.userId` is both its primary key and a foreign key, making preferences one-to-one with a user. Other analytics such as summaries are computed from the underlying log and diary tables rather than stored separately.
