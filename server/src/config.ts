import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env");

if (existsSync(envFile)) {
  // Does not override variables that are already set (tests, CI, the shell).
  process.loadEnvFile(envFile);
}

export interface AppConfig {
  mongodbUri: string;
  port: number;
  clientOrigin: string;
  dbName: string;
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

  return {
    mongodbUri,
    port,
    clientOrigin,
    dbName: resolveDbName(mongodbUri),
  };
}
