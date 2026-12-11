"use client";

import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Fingerprint, Lock, Mail } from "./fa-icons";
import { isPasskeySupported, loginWithPasskey } from "@/lib/client/webauthn";
import { BrandSparkleIcon } from "./BrandLogo";

interface LoginScreenProps {
  onSuccess: (user: { email: string; role: "admin" | "team" }) => void;
  initialNotice?: string | null;
}

export function LoginScreen({ onSuccess, initialNotice }: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialNotice || null);
  const [passkeyReady, setPasskeyReady] = useState(false);
  useEffect(() => {
    setPasskeyReady(isPasskeySupported());
  }, []);

  async function handlePasskey() {
    if (bioBusy) return;
    setBioBusy(true);
    setError(null);
    try {
      const user = await loginWithPasskey();
      onSuccess(user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível entrar com biometria.",
      );
    } finally {
      setBioBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        user?: { email: string; role: "admin" | "team" };
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Não foi possível entrar.");
        return;
      }
      onSuccess(json.user || { email: email.trim(), role: "team" });
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="nl-login-screen h-[100dvh] w-full overflow-y-auto overscroll-y-contain nl-scroll-region relative overflow-x-hidden bg-gradient-to-b from-[#031e29] via-[#06212c] to-[#0a2e3c] text-[var(--nl-ink)] px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] flex flex-col justify-between">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full bg-gradient-to-b from-[#0ec0e0]/25 via-[#004e5c]/20 to-transparent blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-12 -right-20 w-64 h-64 rounded-full bg-gradient-to-tr from-[#004e5c]/30 to-transparent blur-3xl"
      />

      <div className="h-4" />

      <main className="relative z-10 w-full max-w-[390px] mx-auto flex flex-col items-center gap-6 my-auto py-6 nl-screen-enter">
        <div className="flex flex-col items-center text-center gap-3">
          <div className="rounded-[22px] p-1.5 bg-gradient-to-b from-[#0ec0e0]/25 to-[#113f52]/60 backdrop-blur-2xl border border-[#0ec0e0]/35 shadow-[0_14px_36px_rgba(14,192,224,0.22),inset_0_1px_0_rgba(255,255,255,0.22)]">
            <BrandSparkleIcon className="w-16 h-16 rounded-[18px]" />
          </div>
          <img
            src="/brand/north-cleaning-atl-logo.webp"
            alt="North Cleaning ATL"
            width={400}
            height={188}
            className="h-12 w-auto object-contain"
          />
        </div>

        <section className="w-full nl-glass-card p-6 flex flex-col gap-4">
          <header className="text-center">
            <h1 className="nl-headline text-[22px] leading-7 text-[var(--nl-ink)]">
              North Live
            </h1>
            <p className="nl-body-sm text-[var(--nl-muted)] mt-1">
              Central ao vivo de agenda, cleaners e pagamentos
            </p>
          </header>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label
              htmlFor="login-email"
              className="w-full flex flex-col gap-1"
            >
              <span className="nl-label-lg text-[var(--nl-muted)]">E-mail</span>
              <div className="relative flex items-center">
                <Mail
                  className="w-[18px] h-[18px] text-[#46d3ec] absolute left-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="nl-input pl-10"
                />
              </div>
            </label>

            <label
              htmlFor="login-pass"
              className="w-full flex flex-col gap-1"
            >
              <span className="nl-label-lg text-[var(--nl-muted)]">Senha</span>
              <div className="relative flex items-center">
                <Lock
                  className="w-[18px] h-[18px] text-[#46d3ec] absolute left-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="login-pass"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  className="nl-input pl-10 pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                  className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--nl-muted)] hover:text-[var(--nl-ink)] absolute right-1 nl-press"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            {error ? (
              <p
                role="alert"
                className="text-sm text-[#ffb4ab] bg-[#93000a]/30 border border-[#ffb4ab]/30 rounded-2xl px-3.5 py-2.5"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="nl-btn-primary w-full min-h-12 text-[14px] disabled:opacity-60"
            >
              {loading ? "Entrando…" : "Entrar"}
            </button>

            {passkeyReady ? (
              <button
                type="button"
                disabled={bioBusy}
                onClick={() => void handlePasskey()}
                className="w-full min-h-[48px] rounded-full border border-[var(--nl-primary)]/40 bg-[var(--nl-fill)]/10 text-[var(--nl-bright)] nl-label-lg inline-flex items-center justify-center gap-2 nl-press disabled:opacity-60"
              >
                <Fingerprint className="w-4 h-4" aria-hidden="true" />
                {bioBusy ? "Aguardando biometria…" : "Entrar com Face ID"}
              </button>
            ) : null}
          </form>

          <p className="nl-body-sm text-[var(--nl-muted)] text-center text-pretty">
            Entre com o e-mail e a senha cadastrados pelo administrador.
          </p>
        </section>
      </main>

      <footer className="relative z-10 text-center pt-4">
        <p className="nl-label text-[var(--nl-muted)]">
          North Cleaning Services LLC · Atlanta, GA
        </p>
      </footer>
    </div>
  );
}
