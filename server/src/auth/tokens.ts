import { getConfig } from "../config.js";
import { ConnectionModel } from "../models/Connection.js";
import { isProvider, type Provider } from "./types.js";
import { decryptToken, encryptToken, loadTokenKey } from "./tokenCrypto.js";

export function tokenAad(userId: string, provider: string): string {
  return `${userId}:${provider}`;
}

export interface StoredProviderToken {
  userId: string;
  provider: Provider;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scopes: string[];
}

/**
 * Replace the access token for this user and provider. Refresh token and
 * expiry are written when the provider returned them. A failure is logged
 * without the token so sign-in can still succeed.
 */
export async function saveProviderToken(input: StoredProviderToken): Promise<void> {
  const secrets = [input.accessToken, input.refreshToken ?? ""].filter((value) => value.length > 0);
  try {
    const key = loadTokenKey(getConfig().tokenEncryptionKey);
    const aad = tokenAad(input.userId, input.provider);
    const access = encryptToken(input.accessToken, aad, key);
    const set: Record<string, unknown> = {
      accessToken: access.stored,
      scopes: input.scopes,
      keyVersion: access.keyVersion,
    };
    if (input.refreshToken) {
      set.refreshToken = encryptToken(input.refreshToken, aad, key).stored;
    }
    const update: { $set: Record<string, unknown>; $unset?: { expiresAt: "" } } = { $set: set };
    if (input.expiresAt) {
      set.expiresAt = input.expiresAt;
    } else {
      // A later token with no expiry must not keep the previous expiry.
      update.$unset = { expiresAt: "" };
    }
    try {
      await ConnectionModel.findOneAndUpdate(
        { userId: input.userId, provider: input.provider },
        update,
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      await ConnectionModel.findOneAndUpdate({ userId: input.userId, provider: input.provider }, update);
    }
  } catch (error) {
    console.error(
      `Failed to store ${input.provider} token for user ${input.userId}: ${safeErrorName(error, secrets)}`,
    );
  }
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function safeErrorName(error: unknown, secrets: string[]): string {
  const name = error instanceof Error ? error.name : "Error";
  const message = error instanceof Error ? error.message : "";
  if (secrets.some((secret) => message.includes(secret))) return name;
  return message ? `${name}: ${message}` : name;
}

/** Decrypted access token for a future server-side proxy. Null when none is stored. */
export async function getTokenFor(userId: string, provider: string): Promise<string | null> {
  if (!isProvider(provider)) return null;
  const connection = await ConnectionModel.findOne({ userId, provider }).select("+accessToken");
  if (!connection?.accessToken) return null;
  const key = loadTokenKey(getConfig().tokenEncryptionKey);
  return decryptToken(connection.accessToken, tokenAad(userId, provider), key);
}
