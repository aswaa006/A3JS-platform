# Environment & Vercel Setup (`ENVIRONMENT_SETUP.md`)

Required environment variables (see `.env.example`):
1. `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL.
2. `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase anon/public key.
3. `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000` locally, or your Vercel domain in production.

In Supabase Dashboard -> **Authentication -> URL Configuration**, add `<SITE_URL>/auth/callback` to **Redirect URLs**.
