# A3JS-platform

Public website, Supabase authentication, developer profiles, project metadata ownership, and **A3JS Dashboard** for the **A3JS** procedural Three.js ecosystem.

## Stack

- **Framework**: Next.js 15.3 (App Router) + React 19.1 + TypeScript 5.8
- **Styling**: Tailwind CSS 4.1
- **Auth & Database**: Supabase (`@supabase/supabase-js`, `@supabase/ssr`) + PostgreSQL Row Level Security
- **Deployment Target**: Vercel

## Quick Start

```bash
cp .env.example .env.local
# Fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install
npm run dev
```

Apply `supabase/migrations/001_initial_schema.sql` in your Supabase project's SQL Editor.
