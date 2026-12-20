import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTokenKey } from "./auth/tokenCrypto.js";

const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env");

if (existsSync(envFile)) {
  // Does not override variables that are already set (tests, CI, the shell).
  process.loadEnvFile(envFile);
}

export interface ProviderCredentials {
  clientId: string;
  clientSecret: string;
}

export interface AppConfig {
  mongodbUri: string;
  port: number;
  clientOrigin: string;
  dbName: string;
  /** Absolute http(s) origin with no path and no trailing slash. */
  appBaseUrl: string;
  sessionSecret: string;
  /** Base64 that decodes to 32 bytes. Validated, not decoded, so callers can reload it. */
  tokenEncryptionKey: string;
  github: ProviderCredentials | null;
  google: ProviderCredentials | null;
}

/**
 * Database name: `MONGODB_DB`, then the path of `MONGODB_URI`, then `dash4devs`.
 * Earlier versions stored documents in the `tasks` database.
 */
export function resolveDbName(mongodbUri: string): string {
  const fromEnv = process.env.MONGODB_DB?.trim();
  if (fromEnv) return fromEnv;

  const withoutQuery = mongodbUri.split("?")[0] ?? mongodbUri;
  const schemeIndex = withoutQuery.indexOf("://");
  if (schemeIndex === -1) return "dash4devs";

  const afterScheme = withoutQuery.slice(schemeIndex + 3);
  const slashIndex = afterScheme.indexOf("/");
  if (slashIndex === -1) return "dash4devs";

  const name = decodeURIComponent(afterScheme.slice(slashIndex + 1)).replace(/\/+$/, "");
  return name || "dash4devs";
}

export function getConfig(): AppConfig {
  const mongodbUri = process.env.MONGODB_URI?.trim() ?? "";
  if (!mongodbUri) {
    throw new Error(
      "MONGODB_URI is required. Copy server/.env.example to server/.env and set MONGODB_URI.",
    );
  }

  const portRaw = process.env.PORT;
  const port = portRaw === undefined || portRaw.trim() === "" ? 5050 : Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer from 1 to 65535. Received "${portRaw ?? ""}".`);
  }

  const clientOrigin = process.env.CLIENT_ORIGIN?.trim() || "http://localhost:5173";
  const appBaseUrl = requireAppBaseUrl();
  const sessionSecret = requireSessionSecret();
  const tokenEncryptionKey = process.env.TOKEN_ENCRYPTION_KEY?.trim() ?? "";
  // Throws when the value is missing or is not 32 bytes of base64.
  loadTokenKey(tokenEncryptionKey);

  return {
    mongodbUri,
    port,
    clientOrigin,
    dbName: resolveDbName(mongodbUri),
    appBaseUrl,
    sessionSecret,
    tokenEncryptionKey,
    github: optionalProvider("GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"),
    google: optionalProvider("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"),
  };
}

function requireAppBaseUrl(): string {
  const raw = process.env.APP_BASE_URL?.trim() || "http://localhost:5173";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`APP_BASE_URL must be an absolute http(s) origin. Received "${raw}".`);
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
    throw new Error(`APP_BASE_URL must be an absolute http(s) origin. Received "${raw}".`);
  }
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new Error(
      `APP_BASE_URL must be an absolute http(s) origin with no path. Received "${raw}".`,
    );
  }
  return url.origin;
}

function requireSessionSecret(): string {
  const value = process.env.SESSION_SECRET?.trim() ?? "";
  if (value.length < 32) {
    throw new Error("SESSION_SECRET is required and must be at least 32 characters.");
  }
  return value;
}

function optionalProvider(idEnv: string, secretEnv: string): ProviderCredentials | null {
  const clientId = process.env[idEnv]?.trim() ?? "";
  const clientSecret = process.env[secretEnv]?.trim() ?? "";
  if (clientId.length === 0 && clientSecret.length === 0) return null;
  if (clientId.length === 0 || clientSecret.length === 0) {
    throw new Error(`${idEnv} and ${secretEnv} must both be set or both be omitted.`);
  }
  return { clientId, clientSecret };
}
