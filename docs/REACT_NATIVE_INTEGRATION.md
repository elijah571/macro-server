# React Native Integration Guide

How the Expo app (`../macro`) talks to this backend.

## Base URL

The app reads `EXPO_PUBLIC_API_URL`, defaulting to `http://localhost:4001/api/v1`
(`macro/src/services/api.ts`). This matches the Docker stack, which publishes the
API on host port **4001**.

| Target | `EXPO_PUBLIC_API_URL` |
| --- | --- |
| Web / iOS simulator | `http://localhost:4001/api/v1` (default) |
| Android emulator | `http://10.0.2.2:4001/api/v1` |
| Physical device | `http://<your-LAN-IP>:4001/api/v1` |

Set it in the app's `.env` (Expo) or shell before `npx expo start`.

## Response envelope & unwrapping

Every success is wrapped: `{ success, message, data, meta }`. Errors are
`{ success: false, message, errors[] }`. The app's RTK Query `baseQuery` unwraps
`.data` centrally (`macro/src/services/api.ts`), so each endpoint receives the raw
payload its TypeScript type expects — no per-endpoint changes were needed.

## Auth & token handling

- `register` / `login` / `refresh` return `{ user, accessToken, refreshToken }`.
- Tokens are stored with `expo-secure-store` on native devices (encrypted
  keychain/keystore), and fall back to `AsyncStorage` on web. See
  `macro/src/services/authTokens.ts`.
- The access token (15 min) is attached as `Authorization: Bearer <token>`.
- On a `401`, the base query automatically calls `/auth/refresh`, stores the
  rotated tokens, and retries the original request once. Refresh-token **reuse is
  detected** server-side and revokes all sessions.

## Endpoints consumed by the app

| Hook | Method / Path | Returns (after unwrap) |
| --- | --- | --- |
| `useRegisterMutation` | POST `/auth/register` | `Session` |
| `useLoginMutation` | POST `/auth/login` | `Session` |
| `useLogoutMutation` | POST `/auth/logout` | — |
| `useMeQuery` | GET `/auth/me` | `{ user }` |
| `useGetMealsQuery` | GET `/meals?search&category` | `{ items: Meal[] }` |
| `useGetMealQuery` | GET `/meals/:id` | `Meal` |
| `useCreateMealMutation` | POST `/meals` | `Meal` |
| `useGetDiaryQuery` | GET `/diary` | `DiaryEntry[]` |
| `useAddDiaryMutation` | POST `/diary` | `DiaryEntry` |
| `useGetSettingsQuery` | GET `/settings` | `{ dailyCalorieGoal, waterGoalMl }` |
| `useGetWaterQuery` | GET `/water/today` | `{ amountMl, date }` |
| `useSetWaterMutation` | PUT `/water/today` | `{ amountMl, date }` |

## Error handling

RTK Query surfaces errors as `{ status, data }` where `data` is the error
envelope. Read `error.data.message` for a user-facing message and
`error.data.errors` for field-level validation details.

## Secrets

The app only ever holds the user's own tokens. No backend secrets (JWT secret,
DB/SMTP credentials) are ever sent to or stored on the device.
