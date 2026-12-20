/**
 * OpenAPI 3.0 specification for the Macro API (§24).
 *
 * Hand-authored spec covering the authentication and core domain endpoints with
 * the shared response envelope, security scheme, and representative schemas.
 * Served as interactive docs at /api/v1/docs and raw JSON at /api/v1/docs.json.
 */
const envelope = (dataSchema: object) => ({
  type: 'object',
  properties: {
    success: { type: 'boolean', example: true },
    message: { type: 'string' },
    data: dataSchema,
    meta: { type: 'object', nullable: true },
  },
});

const okMessage = { description: 'Success', content: { 'application/json': { schema: envelope({ type: 'object', nullable: true }) } } };

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Macro API',
    version: '1.0.0',
    description:
      'Backend for the Macro calorie-tracking app. All responses use the envelope `{ success, message, data, meta }`; errors use `{ success:false, message, errors[] }`. Authenticate with a Bearer access token.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  tags: [
    { name: 'Auth' }, { name: 'Users' }, { name: 'Settings' }, { name: 'Nutrition' },
    { name: 'Meals' }, { name: 'Diary' }, { name: 'Water' }, { name: 'Weight' },
    { name: 'Analytics' }, { name: 'Recipes' }, { name: 'Meal Plans' },
    { name: 'Notifications' }, { name: 'Admin' }, { name: 'Health' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: { field: { type: 'string' }, message: { type: 'string' }, code: { type: 'string' } },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          name: { type: 'string' },
          role: { type: 'string', enum: ['user', 'admin'] },
          dailyCalorieGoal: { type: 'integer' },
          waterGoalMl: { type: 'integer' },
        },
      },
      Session: {
        type: 'object',
        properties: {
          user: { $ref: '#/components/schemas/User' },
          accessToken: { type: 'string' },
          refreshToken: { type: 'string' },
        },
      },
      Meal: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: { type: 'string' },
          calories: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          fat: { type: 'number' },
          image: { type: 'string' },
          category: { type: 'string', enum: ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] },
          ingredients: { type: 'array', items: { type: 'string' } },
          instructions: { type: 'array', items: { type: 'string' } },
        },
      },
      DiaryEntry: {
        type: 'object',
        properties: {
          entryId: { type: 'string', format: 'uuid' },
          meal: { $ref: '#/components/schemas/Meal' },
          addedAt: { type: 'string', format: 'date-time' },
        },
      },
    },
    responses: {
      Error: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/register': {
      post: {
        tags: ['Auth'], summary: 'Register a new account', security: [],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['name', 'email', 'password'], properties: { name: { type: 'string' }, email: { type: 'string' }, password: { type: 'string', minLength: 8 } } } } },
        },
        responses: {
          201: { description: 'Created', content: { 'application/json': { schema: envelope({ $ref: '#/components/schemas/Session' }) } } },
          409: { $ref: '#/components/responses/Error' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'], summary: 'Log in', security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } } } } },
        responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope({ $ref: '#/components/schemas/Session' }) } } }, 401: { $ref: '#/components/responses/Error' } },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'], summary: 'Rotate refresh token', security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } } } } } },
        responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope({ $ref: '#/components/schemas/Session' }) } } }, 401: { $ref: '#/components/responses/Error' } },
      },
    },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke a refresh token', security: [], responses: { 200: okMessage } } },
    '/auth/me': { get: { tags: ['Auth'], summary: 'Current user', responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope({ type: 'object', properties: { user: { $ref: '#/components/schemas/User' } } }) } } }, 401: { $ref: '#/components/responses/Error' } } } },
    '/auth/verify-email': { post: { tags: ['Auth'], summary: 'Verify email', security: [], responses: { 200: okMessage } } },
    '/auth/forgot-password': { post: { tags: ['Auth'], summary: 'Request password reset', security: [], responses: { 200: okMessage } } },
    '/auth/reset-password': { post: { tags: ['Auth'], summary: 'Reset password', security: [], responses: { 200: okMessage } } },

    '/users/me': {
      get: { tags: ['Users'], summary: 'Full profile', responses: { 200: okMessage } },
      patch: { tags: ['Users'], summary: 'Update profile', responses: { 200: okMessage } },
      delete: { tags: ['Users'], summary: 'Delete account (password required)', responses: { 200: okMessage } },
    },
    '/settings': {
      get: { tags: ['Settings'], summary: 'Get calorie/water goals', responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope({ type: 'object', properties: { dailyCalorieGoal: { type: 'integer' }, waterGoalMl: { type: 'integer' } } }) } } } } },
      patch: { tags: ['Settings'], summary: 'Update goals', responses: { 200: okMessage } },
    },
    '/nutrition/targets': { get: { tags: ['Nutrition'], summary: 'Calculated targets from profile', responses: { 200: okMessage } } },
    '/nutrition/recalculate': { post: { tags: ['Nutrition'], summary: 'Recompute & persist goals', responses: { 200: okMessage } } },

    '/meals': {
      get: {
        tags: ['Meals'], summary: 'List/search meals',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string', enum: ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] } },
          { name: 'scope', in: 'query', schema: { type: 'string', enum: ['all', 'mine', 'global'] } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer' } },
        ],
        responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope({ type: 'object', properties: { items: { type: 'array', items: { $ref: '#/components/schemas/Meal' } } } }) } } } },
      },
      post: { tags: ['Meals'], summary: 'Create a custom meal', responses: { 201: okMessage } },
    },
    '/meals/{id}': {
      get: { tags: ['Meals'], summary: 'Get a meal', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: okMessage, 404: { $ref: '#/components/responses/Error' } } },
      put: { tags: ['Meals'], summary: 'Update own meal', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: okMessage } },
      delete: { tags: ['Meals'], summary: 'Delete own meal', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: okMessage } },
    },
    '/diary': {
      get: { tags: ['Diary'], summary: 'List diary entries', responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope({ type: 'array', items: { $ref: '#/components/schemas/DiaryEntry' } }) } } } } },
      post: { tags: ['Diary'], summary: 'Add a meal to the diary', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['mealId'], properties: { mealId: { type: 'string', format: 'uuid' }, eatenAt: { type: 'string', format: 'date-time' } } } } } }, responses: { 201: okMessage } },
    },
    '/diary/{id}': {
      put: { tags: ['Diary'], summary: 'Update entry', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: okMessage } },
      delete: { tags: ['Diary'], summary: 'Delete entry', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: okMessage } },
    },
    '/diary/summary': { get: { tags: ['Diary'], summary: 'Daily nutrition summary', responses: { 200: okMessage } } },
    '/water/today': {
      get: { tags: ['Water'], summary: "Today's hydration", responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope({ type: 'object', properties: { amountMl: { type: 'integer' }, date: { type: 'string' } } }) } } } } },
      put: { tags: ['Water'], summary: 'Set today total', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['amountMl'], properties: { amountMl: { type: 'integer' } } } } } }, responses: { 200: okMessage } },
    },
    '/weight': {
      get: { tags: ['Weight'], summary: 'Weight history', responses: { 200: okMessage } },
      post: { tags: ['Weight'], summary: 'Record weight', responses: { 201: okMessage } },
    },
    '/weight/stats': { get: { tags: ['Weight'], summary: 'Stats + BMI', responses: { 200: okMessage } } },
    '/analytics/dashboard': { get: { tags: ['Analytics'], summary: 'Daily dashboard', responses: { 200: okMessage } } },
    '/analytics/weekly': { get: { tags: ['Analytics'], summary: 'Weekly stats', responses: { 200: okMessage } } },
    '/analytics/monthly': { get: { tags: ['Analytics'], summary: 'Monthly stats', responses: { 200: okMessage } } },
    '/recipes': {
      get: { tags: ['Recipes'], summary: 'List recipes', responses: { 200: okMessage } },
      post: { tags: ['Recipes'], summary: 'Create recipe', responses: { 201: okMessage } },
    },
    '/meal-plans': {
      get: { tags: ['Meal Plans'], summary: 'List plans', responses: { 200: okMessage } },
      post: { tags: ['Meal Plans'], summary: 'Create plan', responses: { 201: okMessage } },
    },
    '/meal-plans/{id}/shopping-list': { get: { tags: ['Meal Plans'], summary: 'Shopping list', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: okMessage } } },
    '/notifications/preferences': {
      get: { tags: ['Notifications'], summary: 'Get preferences', responses: { 200: okMessage } },
      patch: { tags: ['Notifications'], summary: 'Update preferences', responses: { 200: okMessage } },
    },
    '/notifications/devices': { post: { tags: ['Notifications'], summary: 'Register push device', responses: { 201: okMessage } } },
    '/admin/users': { get: { tags: ['Admin'], summary: 'List users (admin only)', responses: { 200: okMessage, 403: { $ref: '#/components/responses/Error' } } } },
    '/admin/stats': { get: { tags: ['Admin'], summary: 'Usage stats (admin only)', responses: { 200: okMessage } } },
  },
} as const;
