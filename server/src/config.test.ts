import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { getConfig } from "./config.js";

const KEY = Buffer.alloc(32, 9).toString("base64");

function withEnv(values: Record<string, string | undefined>, run: () => void): void {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const ready: Record<string, string | undefined> = {
  MONGODB_URI: "mongodb://127.0.0.1:27017/dash4devs",
  SESSION_SECRET: "s".repeat(32),
  TOKEN_ENCRYPTION_KEY: KEY,
  APP_BASE_URL: undefined,
  GITHUB_CLIENT_ID: undefined,
  GITHUB_CLIENT_SECRET: undefined,
  GOOGLE_CLIENT_ID: undefined,
  GOOGLE_CLIENT_SECRET: undefined,
};

describe("auth config", () => {
  it("still reports a missing MONGODB_URI before the new variables", () => {
    withEnv({ ...ready, MONGODB_URI: undefined, SESSION_SECRET: undefined }, () => {
      expect(() => getConfig()).toThrow(/MONGODB_URI is required/);
    });
  });

  it("defaults APP_BASE_URL to the Vite origin and omits unconfigured providers", () => {
    withEnv(ready, () => {
      const config = getConfig();
      expect(config.appBaseUrl).toBe("http://localhost:5173");
      expect(config.github).toBeNull();
      expect(config.google).toBeNull();
    });
  });

  it("accepts an origin with a trailing slash and rejects a path or a non-http URL", () => {
    withEnv({ ...ready, APP_BASE_URL: "https://dash4devs.vercel.app/" }, () => {
      expect(getConfig().appBaseUrl).toBe("https://dash4devs.vercel.app");
    });
    withEnv({ ...ready, APP_BASE_URL: "https://dash4devs.vercel.app/app" }, () => {
      expect(() => getConfig()).toThrow(/APP_BASE_URL must be an absolute http\(s\) origin/);
    });
    withEnv({ ...ready, APP_BASE_URL: "dash4devs.vercel.app" }, () => {
      expect(() => getConfig()).toThrow(/APP_BASE_URL must be an absolute http\(s\) origin/);
    });
  });

  it("requires a session secret of at least 32 characters", () => {
    withEnv({ ...ready, SESSION_SECRET: "too-short" }, () => {
      expect(() => getConfig()).toThrow(/SESSION_SECRET is required and must be at least 32/);
    });
  });

  it("requires a 32-byte TOKEN_ENCRYPTION_KEY", () => {
    withEnv({ ...ready, TOKEN_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") }, () => {
      expect(() => getConfig()).toThrow(/TOKEN_ENCRYPTION_KEY/);
    });
  });

  it("treats provider credentials as a pair", () => {
    withEnv(
      { ...ready, GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: undefined },
      () => {
        expect(() => getConfig()).toThrow(
          /GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must both be set or both be omitted/,
        );
      },
    );
    withEnv(
      {
        ...ready,
        GITHUB_CLIENT_ID: "gh-id",
        GITHUB_CLIENT_SECRET: "gh-secret",
        GOOGLE_CLIENT_ID: "go-id",
        GOOGLE_CLIENT_SECRET: "go-secret",
      },
      () => {
        const config = getConfig();
        expect(config.github).toEqual({ clientId: "gh-id", clientSecret: "gh-secret" });
        expect(config.google).toEqual({ clientId: "go-id", clientSecret: "go-secret" });
      },
    );
  });
});
