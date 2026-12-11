import fs from "node:fs/promises";
import path from "node:path";
import { buildSupabaseHeaders } from "./store";

export interface StoredWebAuthnCredential {
  id: string; // base64url credential id
  userEmail: string;
  publicKey: string; // base64url COSE public key
  counter: number;
  transports?: string[];
  createdAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "webauthn.json");

function supaConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

interface DiskStore {
  credentials: StoredWebAuthnCredential[];
}

async function readDisk(): Promise<DiskStore> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as DiskStore;
    return { credentials: Array.isArray(parsed.credentials) ? parsed.credentials : [] };
  } catch {
    return { credentials: [] };
  }
}

async function writeDisk(store: DiskStore): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
  await fs.rename(tmp, DATA_FILE);
}

async function supaFetch<T>(
  supa: { url: string; key: string },
  pathAndQuery: string,
  init: RequestInit = {},
): Promise<T | null> {
  try {
    const res = await fetch(`${supa.url}/rest/v1/${pathAndQuery}`, {
      ...init,
      headers: {
        ...buildSupabaseHeaders(supa.key),
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

type Row = {
  id: string;
  user_email: string;
  public_key: string;
  counter: number;
  transports?: string[];
  created_at?: string;
};

function fromRow(row: Row): StoredWebAuthnCredential {
  return {
    id: row.id,
    userEmail: row.user_email,
    publicKey: row.public_key,
    counter: Number(row.counter || 0),
    transports: Array.isArray(row.transports) ? row.transports : undefined,
    createdAt: row.created_at ? Date.parse(row.created_at) : Date.now(),
  };
}

export async function listCredentials(email?: string): Promise<StoredWebAuthnCredential[]> {
  const supa = supaConfig();
  if (supa) {
    const query = email
      ? `nl_webauthn_credentials?user_email=eq.${encodeURIComponent(email)}&order=created_at.asc`
      : "nl_webauthn_credentials?order=created_at.asc";
    const rows = await supaFetch<Row[]>(supa, query);
    if (rows) return rows.map(fromRow);
  }
  const disk = await readDisk();
  return email
    ? disk.credentials.filter((c) => c.userEmail === email)
    : disk.credentials;
}

export async function findCredential(id: string): Promise<StoredWebAuthnCredential | null> {
  const all = await listCredentials();
  return all.find((c) => c.id === id) || null;
}

export async function saveCredential(cred: StoredWebAuthnCredential): Promise<void> {
  const supa = supaConfig();
  if (supa) {
    const ok = await supaFetch<unknown>(supa, "nl_webauthn_credentials", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({
        id: cred.id,
        user_email: cred.userEmail,
        public_key: cred.publicKey,
        counter: cred.counter,
        transports: cred.transports || [],
      }),
    });
    if (ok !== null) return;
  }
  const disk = await readDisk();
  const next = disk.credentials.filter((c) => c.id !== cred.id);
  next.push(cred);
  await writeDisk({ credentials: next });
}

export async function updateCredentialCounter(id: string, counter: number): Promise<void> {
  const existing = await findCredential(id);
  if (!existing) return;
  await saveCredential({ ...existing, counter });
}

export async function deleteCredentialsForEmail(email: string): Promise<void> {
  const supa = supaConfig();
  if (supa) {
    await supaFetch<unknown>(
      supa,
      `nl_webauthn_credentials?user_email=eq.${encodeURIComponent(email)}`,
      { method: "DELETE" },
    );
    return;
  }
  const disk = await readDisk();
  await writeDisk({
    credentials: disk.credentials.filter((c) => c.userEmail !== email),
  });
}
