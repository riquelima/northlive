"use client";

/** Minimal WebAuthn client helpers (passkey enrolment and sign-in). */

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function isPasskeySupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!navigator.credentials
  );
}

function serializeCredential(cred: PublicKeyCredential): Record<string, unknown> {
  const response = cred.response as AuthenticatorAttestationResponse &
    AuthenticatorAssertionResponse;
  const transports =
    "getTransports" in response ? response.getTransports() : undefined;
  return {
    id: cred.id,
    rawId: toBase64Url(cred.rawId),
    type: cred.type,
    transports,
    response: {
      attestationObject: response.attestationObject
        ? toBase64Url(response.attestationObject)
        : undefined,
      clientDataJSON: toBase64Url(response.clientDataJSON),
      signature: response.signature
        ? toBase64Url(response.signature)
        : undefined,
      userHandle: response.userHandle
        ? toBase64Url(response.userHandle)
        : undefined,
    },
  };
}

/** Creates a passkey for the signed-in user. The server stores the credential. */
export async function registerPasskey(): Promise<void> {
  const optionsRes = await fetch("/api/auth/webauthn/register/options", {
    method: "POST",
  });
  if (!optionsRes.ok) {
    const json = (await optionsRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error || "Não foi possível iniciar o registro.");
  }
  const options = (await optionsRes.json()) as {
    challenge: string;
    rp: { name: string; id: string };
    user: { id: string; name: string; displayName: string };
    pubKeyCredParams: Array<{ type: string; alg: number }>;
    authenticatorSelection?: Record<string, unknown>;
    timeout?: number;
  };

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: fromBase64Url(options.challenge) as BufferSource,
      rp: options.rp,
      user: {
        id: fromBase64Url(options.user.id) as BufferSource,
        name: options.user.name,
        displayName: options.user.displayName,
      },
      pubKeyCredParams: options.pubKeyCredParams as never,
      authenticatorSelection: (options.authenticatorSelection || {
        residentKey: "preferred",
        userVerification: "preferred",
      }) as never,
      timeout: options.timeout,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("O registro foi cancelado.");

  const verifyRes = await fetch("/api/auth/webauthn/register/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(serializeCredential(credential)),
  });
  if (!verifyRes.ok) {
    const json = (await verifyRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error || "Não foi possível salvar a chave.");
  }
}

/** Signs in with a discoverable passkey (Face ID / fingerprint / PIN). */
export async function loginWithPasskey(): Promise<{ email: string; role: "admin" | "team" }> {
  const optionsRes = await fetch("/api/auth/webauthn/login/options", {
    method: "POST",
  });
  if (!optionsRes.ok) throw new Error("Biometria não disponível.");
  const options = (await optionsRes.json()) as {
    challenge: string;
    rpId: string;
    allowCredentials?: Array<{ id: string; type: string }>;
  };

  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: fromBase64Url(options.challenge) as BufferSource,
      rpId: options.rpId,
      userVerification: "required",
      allowCredentials: (options.allowCredentials || []).map((c) => ({
        id: fromBase64Url(c.id) as BufferSource,
        type: c.type as PublicKeyCredentialType,
      })),
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("A autenticação foi cancelada.");

  const verifyRes = await fetch("/api/auth/webauthn/login/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(serializeCredential(credential)),
  });
  const json = (await verifyRes.json().catch(() => ({}))) as {
    error?: string;
    user?: { email: string; role: "admin" | "team" };
  };
  if (!verifyRes.ok || !json.user) {
    throw new Error(json.error || "Não foi possível entrar com biometria.");
  }
  return json.user;
}
