import Link from "next/link";
import { ArrowRight, Box, Layers, ShieldCheck, Users } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { createClient } from "@/lib/supabase/server";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar isAuthenticated={Boolean(user)} />

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              A3JS Ecosystem · Procedural Three.js
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-6xl">
              Build, own, and showcase editable 3D worlds in code.
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-slate-300">
              A3JS connects AI-assisted procedural Three.js generation with an official reusable
              component library and a developer-owned cloud platform. Generate objects in Mode A,
              multi-room environments in Mode B, and manage your projects securely.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href={user ? "/dashboard" : "/register"}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
              >
                {user ? "Open A3JS Dashboard" : "Create Developer Account"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/explore"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-5 py-3 text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
              >
                Explore Public Projects
              </Link>
            </div>
          </div>

          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Box,
                title: "A3JS Core Engine",
                desc: "Mode A object/character sculpting & Mode B multi-view room reconstruction.",
              },
              {
                icon: Layers,
                title: "@a3js/components",
                desc: "30+ validated, reusable procedural Three.js TypeScript components.",
              },
              {
                icon: ShieldCheck,
                title: "Strict Ownership & RLS",
                desc: "PostgreSQL Row Level Security isolates every developer's private projects.",
              },
              {
                icon: Users,
                title: "A3JS Explore",
                desc: "Showcase completed public environments without exposing private source editing.",
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="rounded-xl border border-slate-800 bg-[#0d1320] p-5"
                >
                  <Icon className="h-5 w-5 text-emerald-400" />
                  <h2 className="mt-3 font-semibold text-white">{card.title}</h2>
                  <p className="mt-2 text-sm text-slate-400">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
