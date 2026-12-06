"use client";

import { ArrowRight, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../../services/api";
import { useAuth } from "../../../context/auth-context";

function postLoginPath(user: { permissions: string[] }): string {
  const requestedPath = new URLSearchParams(window.location.search).get("next");
  if (
    requestedPath?.startsWith("/") &&
    !requestedPath.startsWith("//") &&
    !requestedPath.startsWith("/login") &&
    !requestedPath.includes("\\")
  ) {
    return requestedPath;
  }
  return user.permissions.includes("dashboard:read") ? "/dashboard" : "/self-service";
}

export default function LoginPage() {
  const router = useRouter();
  const { login, status, user, error: serviceError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "signed-in") {
      router.replace(postLoginPath(user ?? { permissions: [] }));
    }
  }, [router, status, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const signedInUser = await login(email, password);
      router.replace(postLoginPath(signedInUser));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="app-login-background grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-brand-deep via-brand-primary to-brand-accent-deep px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between xl:px-20">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(255,255,255,0.12),_transparent_54%)]" />
        <div className="absolute -bottom-36 -right-32 h-[440px] w-[440px] rounded-full border border-white/15 opacity-70" />
        <div className="absolute -bottom-20 -right-16 h-[300px] w-[300px] rounded-full border border-white/15 opacity-60" />
        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl border border-white/15 bg-white/10 text-white shadow-lg">
            <LockKeyhole size={21} />
          </div>
          <div>
            <p className="font-semibold tracking-wide">WORKFORCE</p>
            <p className="text-xs text-brand-light">Attendance management</p>
          </div>
        </div>
        <div className="relative max-w-xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-brand-light">
            Operations, in sync
          </p>
          <h1 className="text-5xl font-semibold leading-tight tracking-tight xl:text-6xl">
            A clearer view of your workforce.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-white/75">
            Manage people, attendance and daily operations from one secure workspace.
          </p>
        </div>
        <p className="relative text-sm text-white/60">Employee Attendance &amp; Workforce Management</p>
      </section>

      <section className="flex items-center justify-center px-6 py-8 sm:px-10 sm:py-12">
        <div className="w-full max-w-md rounded-[28px] border border-white/70 bg-white p-7 shadow-[0_24px_70px_rgba(4,36,26,0.28)] sm:p-10">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-brand-light text-brand-primary">
              <LockKeyhole size={20} />
            </div>
            <span className="font-semibold text-slate-900">WORKFORCE</span>
          </div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand-accent-ink">Secure sign in</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">Welcome back</h2>
          <p className="mt-2 text-slate-500">Sign in with your organization account to continue.</p>

          <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700" htmlFor="email">
                Email address
              </label>
              <input
                autoComplete="username"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-brand-secondary focus:ring-4 focus:ring-blue-100"
                id="email"
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700" htmlFor="password">
                Password
              </label>
              <input
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-brand-secondary focus:ring-4 focus:ring-blue-100"
                id="password"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </div>
            {(error || serviceError) && (
              <p aria-live="polite" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error ?? serviceError}
              </p>
            )}
            <button
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-3.5 font-semibold text-white transition hover:bg-brand-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
              disabled={submitting || status === "loading"}
              type="submit"
            >
              {submitting ? "Signing in..." : "Sign in"}
              {!submitting && <ArrowRight size={18} />}
            </button>
          </form>

          <p className="mt-8 text-center text-xs leading-5 text-slate-500">
            Access is managed by your organization administrator.
          </p>
        </div>
      </section>
    </main>
  );
}
