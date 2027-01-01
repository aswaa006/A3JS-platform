# A3JS-platform Architecture

- **Public Routes** (`/`, `/about`, `/explore`, `/components`, `/docs`, `/login`, `/register`, `/reset-password`): Accessible without authentication.
- **Protected Routes** (`/dashboard`, `/projects`, `/projects/[id]`, `/profile`, `/settings`): Enforced by `src/middleware.ts` and server-side `supabase.auth.getUser()` checks.
- **Metadata Only**: Source code lives in developers' local workspaces (`A3JS`) and GitHub repos; PostgreSQL stores only project metadata and ownership.
