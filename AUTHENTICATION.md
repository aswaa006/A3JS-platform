# Authentication (`AUTHENTICATION.md`)

Uses **Supabase Auth** (`@supabase/ssr`) with cookie-based SSR sessions:
- Email registration (`/register`) with `emailRedirectTo` -> `/auth/callback`
- Email login (`/login`)
- Password reset (`/reset-password`)
- Sign out (`supabase.auth.signOut()`)
- Middleware route protection (`src/middleware.ts`)
