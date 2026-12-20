import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** First key. The version is part of the stored ciphertext and the Connection document. */
export const TOKEN_KEY_VERSION = 1;

const KEY_ERROR = "TOKEN_ENCRYPTION_KEY must be base64 that decodes to exactly 32 bytes.";

/**
 * Validate a base64 TOKEN_ENCRYPTION_KEY and return the raw 32-byte AES key.
 * Rejects missing, non-base64, and wrong-length values.
 */
export function loadTokenKey(encoded: string): Buffer {
  const trimmed = encoded.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    throw new Error(KEY_ERROR);
  }
  const key = Buffer.from(trimmed, "base64");
  if (key.length !== 32) {
    throw new Error(KEY_ERROR);
  }
  const canonical = key.toString("base64").replace(/=+$/, "");
  const given = trimmed.replace(/=+$/, "");
  if (canonical !== given) {
    throw new Error(KEY_ERROR);
  }
  return key;
}

export interface EncryptedToken {
  stored: string;
  keyVersion: number;
}

/**
 * AES-256-GCM. Stored form: `v<keyVersion>.<iv b64>.<tag b64>.<ciphertext b64>`.
 * `aad` is bound as additional authenticated data (use `<userId>:<provider>`).
 */
export function encryptToken(plaintext: string, aad: string, key: Buffer): EncryptedToken {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const stored = [
    `v${TOKEN_KEY_VERSION}`,
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(".");
  return { stored, keyVersion: TOKEN_KEY_VERSION };
}

/** Throws on tamper, a wrong key, a wrong AAD, a bad shape, or an unknown key version. */
export function decryptToken(stored: string, aad: string, key: Buffer): string {
  const match =
    /^v(\d+)\.([A-Za-z0-9+/]+={0,2})\.([A-Za-z0-9+/]+={0,2})\.([A-Za-z0-9+/]*={0,2})$/.exec(
      stored,
    );
  if (!match) {
    throw new Error("Token could not be decrypted");
  }
  const version = Number(match[1]);
  if (!Number.isInteger(version) || version !== TOKEN_KEY_VERSION) {
    throw new Error("Unknown token key version");
  }
  const iv = Buffer.from(match[2] ?? "", "base64");
  const tag = Buffer.from(match[3] ?? "", "base64");
  const ciphertext = Buffer.from(match[4] ?? "", "base64");
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Token could not be decrypted");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Token could not be decrypted");
  }
}
