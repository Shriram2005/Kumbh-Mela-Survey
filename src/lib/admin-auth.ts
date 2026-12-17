import { createServerFn } from "@tanstack/react-start";

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function getAdminPassword(): string | undefined {
  if (typeof process !== "undefined" && process.env) {
    return process.env["ADMIN_PASSWORD"] || undefined;
  }
  return undefined;
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  const len = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < len; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  const bytes = new Uint8Array(sigBuffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export const loginAdmin = createServerFn({ method: "POST" })
  .validator((data: { password: string }) => data)
  .handler(async ({ data }): Promise<{ ok: boolean; token?: string; error?: string }> => {
    const expected = getAdminPassword();
    if (!expected) {
      return {
        ok: false,
        error: "Admin password is not configured on the server. Set ADMIN_PASSWORD in .env.",
      };
    }

    const provided = typeof data?.password === "string" ? data.password : "";
    if (!provided || !timingSafeEqual(provided, expected)) {
      return { ok: false, error: "Incorrect password. Please try again." };
    }

    const expiresAt = String(Date.now() + TOKEN_TTL_MS);
    const signature = await signPayload(expiresAt, expected);
    return { ok: true, token: `${expiresAt}.${signature}` };
  });

export const verifyAdminSession = createServerFn({ method: "POST" })
  .validator((data: { token: string }) => data)
  .handler(async ({ data }): Promise<{ valid: boolean }> => {
    const expected = getAdminPassword();
    if (!expected || !data?.token) {
      return { valid: false };
    }

    const parts = data.token.split(".");
    if (parts.length !== 2) return { valid: false };

    const [expiresAtStr, providedSig] = parts;
    const expiresAt = Number(expiresAtStr);
    if (!expiresAtStr || !providedSig || !Number.isFinite(expiresAt) || Date.now() > expiresAt) {
      return { valid: false };
    }

    const expectedSig = await signPayload(expiresAtStr, expected);
    return { valid: timingSafeEqual(providedSig, expectedSig) };
  });
