"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export default function LoginPage() {
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw]     = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const router = useRouter();
  const supabase = createClient();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      router.push("/command");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-brand-black flex items-center justify-center px-4">
      {/* Background grid */}
      <div
        className="fixed inset-0 opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(rgba(201,168,76,1) 1px, transparent 1px), linear-gradient(90deg, rgba(201,168,76,1) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <div className="relative w-full max-w-sm">
        {/* Logo mark */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-surface border border-brand-border-gold shadow-gold-glow mb-4">
            <span className="text-gold-gradient text-2xl font-bold tracking-tighter">RV</span>
          </div>
          <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
            War Room
          </h1>
          <p className="text-sm text-ink-muted mt-1">Godseye v4.0 · Command Center</p>
        </div>

        {/* Card */}
        <form
          onSubmit={handleLogin}
          className="card p-6 space-y-5 shadow-surface-md"
        >
          {/* Email */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-secondary uppercase tracking-widest">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="sunny@royalishveda.com"
              className={cn(
                "w-full bg-brand-surface2 border border-brand-border rounded-lg px-3 py-2.5",
                "text-sm text-ink-primary placeholder:text-ink-muted",
                "focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold/30",
                "transition-all duration-150"
              )}
            />
          </div>

          {/* Password */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-secondary uppercase tracking-widest">
              Password
            </label>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className={cn(
                  "w-full bg-brand-surface2 border border-brand-border rounded-lg px-3 py-2.5 pr-10",
                  "text-sm text-ink-primary placeholder:text-ink-muted",
                  "focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold/30",
                  "transition-all duration-150"
                )}
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-secondary transition-colors"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="text-xs text-status-error bg-status-error/10 border border-status-error/20 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className={cn(
              "btn-gold w-full flex items-center justify-center gap-2",
              loading && "opacity-60 cursor-not-allowed"
            )}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {loading ? "Signing in…" : "Enter War Room"}
          </button>
        </form>

        <p className="text-center text-xs text-ink-muted mt-6">
          RoyalishVeda · Internal Dashboard · v4.0
        </p>
      </div>
    </div>
  );
}
