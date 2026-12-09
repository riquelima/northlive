"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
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
  const [error, setError] = useState<string | null>(initialNotice || null);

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
    <div className="h-[100dvh] w-full overflow-y-auto overscroll-y-contain nl-scroll-region flex flex-col justify-between bg-gradient-to-b from-[#031E29] via-[#06212C] to-[#0A2E3C] text-white px-5 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-[430px] mx-auto flex-1 flex flex-col justify-center py-6 nl-screen-enter">
        {/* Top brand card */}
        <div className="flex flex-col items-center text-center mb-7">
          <div className="mb-4 rounded-[22px] p-1.5 bg-[#0EC0E0]/15 border border-[#0EC0E0]/30 shadow-[0_12px_36px_rgba(14,192,224,0.2)]">
            <BrandSparkleIcon className="w-16 h-16 rounded-[18px]" />
          </div>
          <img
            src="/brand/north-cleaning-atl-logo.webp"
            alt="North Cleaning ATL"
            className="h-12 w-auto object-contain brightness-110"
          />
          <p className="text-[13px] text-[#9BB8C4] mt-2.5">
            Central ao vivo de agenda, cleaners e pagamentos
          </p>
        </div>

        {/* Login card */}
        <div className="rounded-[28px] bg-[#06212C]/80 backdrop-blur-2xl border border-[#1D6480]/45 p-5 shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-[#B3C8D1] mb-1.5"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-[#46D3EC] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl bg-[#06212C] border border-[#1D6480]/60 text-white text-base placeholder:text-[#6B8A97] focus:outline-none focus:border-[#0EC0E0]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-pass"
                className="block text-xs font-semibold text-[#B3C8D1] mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-[#46D3EC] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
                  className="w-full min-h-[48px] pl-10 pr-12 rounded-xl bg-[#06212C] border border-[#1D6480]/60 text-white text-base placeholder:text-[#6B8A97] focus:outline-none focus:border-[#0EC0E0]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-[#9BB8C4] hover:text-white hover:bg-white/10 absolute right-1.5 top-1/2 -translate-y-1/2 nl-tap-sm"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <p
                role="alert"
                className="text-sm text-[#FFB4AB] bg-[#93000A]/30 border border-[#FFB4AB]/30 rounded-xl px-3.5 py-2.5"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[50px] rounded-xl bg-gradient-to-r from-[#8DDDF0] to-[#0EC0E0] hover:from-[#A6E8F7] hover:to-[#46D3EC] text-[#031E29] font-bold text-base shadow-lg shadow-[#0EC0E0]/25 nl-tap disabled:opacity-60"
            >
              {loading ? "Entrando…" : "Entrar"}
            </button>
          </form>

          <p className="text-[12px] text-[#B3C8D1]/80 text-center mt-4 leading-relaxed">
            Entre com o e-mail e a senha cadastrados pelo administrador.
          </p>
        </div>
      </div>

      <p className="text-center text-[11px] text-[#7DA0AF]">
        North Cleaning Services LLC · Atlanta, GA
      </p>
    </div>
  );
}
