import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import type { Express } from "express";
import passport from "passport";
import { createApp } from "../app.js";
import { decryptToken } from "../auth/tokenCrypto.js";
import { getTokenFor, tokenAad } from "../auth/tokens.js";
import { ConnectionModel } from "../models/Connection.js";
import { UserModel } from "../models/User.js";
import { signInAs } from "../test/authAgent.js";
import type { Provider } from "../auth/types.js";

interface OAuthStrategy {
  userProfile: (accessToken: string, done: (err: Error | null, profile?: unknown) => void) => void;
  _oauth2: {
    getOAuthAccessToken: (
      code: string,
      params: Record<string, string>,
      done: (
        err: Error | null,
        accessToken?: string,
        refreshToken?: string,
        params?: Record<string, unknown>,
      ) => void,
    ) => void;
  };
}

interface OAuthFixture {
  accessToken: string;
  refreshToken?: string;
  params: Record<string, unknown>;
  profile: {
    id: string;
    displayName?: string;
    username?: string;
    emails?: Array<{ value: string; verified?: boolean }>;
    photos?: Array<{ value: string }>;
  };
}

const oauth: OAuthFixture = {
  accessToken: "access-plain-value",
  refreshToken: "refresh-plain-value",
  params: {},
  profile: { id: "gh-ada", displayName: "Ada Lovelace", username: "ada" },
};

function resetOAuth(): void {
  oauth.accessToken = "access-plain-value";
  oauth.refreshToken = "refresh-plain-value";
  oauth.params = { expires_in: 3600 };
  oauth.profile = {
    id: "gh-ada",
    displayName: "Ada Lovelace",
    username: "ada",
    emails: [{ value: "ada@example.com", verified: true }],
    photos: [{ value: "https://example.com/ada.png" }],
  };
}

function installOAuthStubs(): void {
  const lookup = passport as unknown as { _strategy(name: string): OAuthStrategy | undefined };
  for (const name of ["github", "google"]) {
    const strategy = lookup._strategy(name);
    if (!strategy) throw new Error(`Missing ${name} strategy`);
    strategy.userProfile = (_accessToken, done) => {
      done(null, oauth.profile);
    };
    strategy._oauth2.getOAuthAccessToken = (_code, _params, done) => {
      done(null, oauth.accessToken, oauth.refreshToken, oauth.params);
    };
  }
}

let mongod: MongoMemoryServer;
let app: Express;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  delete process.env.MONGODB_DB;
  process.env.GITHUB_CLIENT_ID = "github-client";
  process.env.GITHUB_CLIENT_SECRET = "github-secret";
  process.env.GOOGLE_CLIENT_ID = "google-client";
  process.env.GOOGLE_CLIENT_SECRET = "google-secret";
  delete process.env.APP_BASE_URL;

  mongoose.set("bufferCommands", false);
  await mongoose.connect(process.env.MONGODB_URI, { dbName: "dash4devs" });
  await UserModel.init();
  await ConnectionModel.init();
  app = createApp();
  installOAuthStubs();
});

beforeEach(() => {
  resetOAuth();
});

afterEach(async () => {
  await UserModel.deleteMany({});
  await ConnectionModel.deleteMany({});
  await mongoose.connection.collection("sessions").deleteMany({});
});

afterAll(async () => {
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  await mongoose.disconnect();
  await mongod.stop();
});

async function start(agent: request.Agent, provider: Provider, link = false) {
  const path = link ? `/api/auth/${provider}/link` : `/api/auth/${provider}`;
  const response = link ? await agent.post(path) : await agent.get(path);
  expect(response.status).toBe(302);
  const location = String(response.headers.location);
  const state = new URL(location).searchParams.get("state") ?? "";
  expect(state.length).toBeGreaterThan(0);
  return { response, location, state };
}

function callback(agent: request.Agent, provider: Provider, state: string) {
  return agent.get(
    `/api/auth/${provider}/callback?code=test-code&state=${encodeURIComponent(state)}`,
  );
}

describe("auth routes", () => {
  it("reports providers when signed out and the user when signed in", async () => {
    const signedOut = await request(app).get("/api/auth/me");
    expect(signedOut.status).toBe(401);
    expect(signedOut.body).toEqual({
      error: "Not signed in",
      providers: { github: true, google: true },
    });

    const agent = request.agent(app);
    const started = await start(agent, "github");
    expect(started.location).toContain("https://github.com/login/oauth/authorize");
    expect(started.location).toContain("code_challenge=");
    expect(started.location).toContain("code_challenge_method=S256");
    expect(String(started.response.headers["set-cookie"])).toContain("d4d.sid");
    expect(await mongoose.connection.collection("sessions").countDocuments()).toBeGreaterThan(0);

    const done = await callback(agent, "github", started.state);
    expect(done.status).toBe(302);
    expect(done.headers.location).toBe("/");

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({
      displayName: "Ada Lovelace",
      avatarUrl: "https://example.com/ada.png",
    });
    expect(me.body.user.identities).toEqual([
      expect.objectContaining({
        provider: "github",
        email: "ada@example.com",
        username: "ada",
      }),
    ]);
    expect(me.body.providers).toEqual({ github: true, google: true });
    const body = JSON.stringify(me.body);
    expect(body).not.toContain("access-plain-value");
    expect(body).not.toContain("refresh-plain-value");
    expect(body).not.toContain("accessToken");

    const connections = await agent.get("/api/auth/connections");
    expect(connections.status).toBe(200);
    expect(JSON.stringify(connections.body)).not.toContain("access-plain-value");
    expect(connections.body.connections[0]).not.toHaveProperty("accessToken");
    expect(connections.body.connections[0]).not.toHaveProperty("refreshToken");

    expect(await getTokenFor(me.body.user.id as string, "github")).toBe("access-plain-value");
    const stored = await ConnectionModel.findOne({
      userId: me.body.user.id,
      provider: "github",
    }).select("+accessToken +refreshToken");
    expect(stored?.accessToken).not.toContain("access-plain-value");
    expect(stored?.refreshToken).not.toContain("refresh-plain-value");
    expect(stored?.keyVersion).toBe(1);
    expect(stored?.expiresAt).toBeInstanceOf(Date);
    expect(decryptToken(stored?.accessToken ?? "", tokenAad(me.body.user.id as string, "github"), BufferKey())).toBe(
      "access-plain-value",
    );

    const logout = await agent.post("/api/auth/logout");
    expect(logout.status).toBe(204);
    expect(logout.text).toBe("");
    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
    expect(after.body.error).toBe("Not signed in");
  });

  it("fails a callback whose state does not match the session", async () => {
    const agent = request.agent(app);
    const started = await start(agent, "github");
    const mismatch = await agent.get(
      `/api/auth/github/callback?code=test-code&state=${started.state}nope`,
    );
    expect(mismatch.status).toBe(302);
    expect(mismatch.headers.location).toBe("/login?error=state_mismatch");

    const missing = await agent.get("/api/auth/github/callback?code=test-code");
    expect(missing.status).toBe(302);
    expect(missing.headers.location).toBe("/login?error=state_mismatch");
  });

  it("redirects access_denied without the provider's error text", async () => {
    const agent = request.agent(app);
    const response = await agent.get(
      "/api/auth/github/callback?error=access_denied&error_description=super-secret-provider-text",
    );
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("/login?error=access_denied");
    expect(String(response.headers.location)).not.toContain("super-secret");
  });

  it("requires a session to start linking", async () => {
    const response = await request(app).post("/api/auth/google/link");
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Not signed in" });

    const signedIn = await signInAs(app, { displayName: "Linker" });
    const getLink = await signedIn.agent.get("/api/auth/google/link");
    expect(getLink.status).toBe(404);

    const crossOrigin = await signedIn.agent
      .post("/api/auth/google/link")
      .set("Origin", "https://evil.example");
    expect(crossOrigin.status).toBe(403);
    expect(crossOrigin.body).toEqual({ error: "Forbidden" });
  });

  it("links a new provider and refuses an identity or provider that is already used", async () => {
    const user = await signInAs(app, { displayName: "Ada", providerId: "gh-base" });
    oauth.profile = {
      id: "go-linked",
      displayName: "Ada",
      emails: [{ value: "ada@example.com", verified: true }],
    };
    oauth.accessToken = "google-access-plain";
    const started = await start(user.agent, "google", true);
    expect(started.location).toContain("https://accounts.google.com/o/oauth2/v2/auth");
    expect(started.location).toContain("code_challenge=");
    const linked = await callback(user.agent, "google", started.state);
    expect(linked.status).toBe(302);
    expect(linked.headers.location).toBe("/settings/connections");
    const me = await user.agent.get("/api/auth/me");
    expect(me.body.user.id).toBe(user.userId);
    expect(me.body.user.identities).toHaveLength(2);
    expect(JSON.stringify(me.body)).not.toContain("google-access-plain");
    expect(await getTokenFor(user.userId, "google")).toBe("google-access-plain");

    oauth.profile = { id: "gh-other-account", displayName: "Ada" };
    const second = await start(user.agent, "github", true);
    const refused = await callback(user.agent, "github", second.state);
    expect(refused.headers.location).toBe("/settings/connections?error=provider_already_linked");
    expect((await UserModel.findById(user.userId))?.identities).toHaveLength(2);

    const owner = await signInAs(app, { displayName: "Owner", providerId: "gh-owned" });
    oauth.profile = { id: "gh-owned", displayName: "Owner" };
    const steal = await start(user.agent, "github", true);
    const blocked = await callback(user.agent, "github", steal.state);
    expect(blocked.headers.location).toBe("/settings/connections?error=identity_in_use");
    expect((await UserModel.findById(user.userId))?.identities).toHaveLength(2);
    expect((await UserModel.findById(owner.userId))?.identities).toHaveLength(1);

    const removed = await user.agent.delete("/api/auth/connections/google");
    expect(removed.status).toBe(204);
    expect(await getTokenFor(user.userId, "google")).toBeNull();
    const last = await user.agent.delete("/api/auth/connections/github");
    expect(last.status).toBe(409);
    expect(last.body).toEqual({
      error: "Cannot remove the last sign-in method",
      code: "last_identity",
    });
    expect((await UserModel.findById(user.userId))?.identities).toHaveLength(1);
  });

  it("signs in as a new user when an unknown identity arrives on an existing session", async () => {
    const current = await signInAs(app, { displayName: "Current", providerId: "gh-current" });
    oauth.profile = {
      id: "go-brand-new",
      displayName: "New Person",
      emails: [{ value: "tester@example.com" }],
    };
    const started = await start(current.agent, "google");
    const done = await callback(current.agent, "google", started.state);
    expect(done.headers.location).toBe("/");
    const me = await current.agent.get("/api/auth/me");
    expect(me.body.user.displayName).toBe("New Person");
    expect(me.body.user.id).not.toBe(current.userId);
    const original = await UserModel.findById(current.userId);
    expect(original?.identities).toHaveLength(1);
    expect(original?.identities[0]?.provider).toBe("github");
  });

  it("still signs in when storing the provider token fails, and the log omits the token", async () => {
    oauth.accessToken = "must-not-be-logged";
    const update = vi
      .spyOn(ConnectionModel, "findOneAndUpdate")
      .mockRejectedValue(new Error("write failed must-not-be-logged"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const agent = request.agent(app);
      const started = await start(agent, "github");
      const done = await callback(agent, "github", started.state);
      expect(done.headers.location).toBe("/");
      const me = await agent.get("/api/auth/me");
      expect(me.status).toBe(200);
      const logged = errorSpy.mock.calls.flat().map(String).join(" ");
      expect(logged).not.toContain("must-not-be-logged");
      expect(await getTokenFor(me.body.user.id as string, "github")).toBeNull();
    } finally {
      update.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("returns 503 when a provider is not configured", async () => {
    const previousId = process.env.GOOGLE_CLIENT_ID;
    const previousSecret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    try {
      const response = await request(app).get("/api/auth/google");
      expect(response.status).toBe(503);
      expect(response.body).toEqual({ error: "Google sign-in is not configured" });
      const link = await request(app).post("/api/auth/google/link");
      expect(link.status).toBe(503);
      expect(link.body).toEqual({ error: "Google sign-in is not configured" });
    } finally {
      process.env.GOOGLE_CLIENT_ID = previousId;
      process.env.GOOGLE_CLIENT_SECRET = previousSecret;
    }
  });

  it("rejects cross-origin writes and allows this app and the request origin", async () => {
    const { agent } = await signInAs(app);
    const evil = await agent
      .post("/api/tasks")
      .set("Origin", "https://evil.example")
      .send({ name: "Nope", priority: "Low" });
    expect(evil.status).toBe(403);
    expect(evil.body).toEqual({ error: "Forbidden" });

    const allowed = await agent
      .post("/api/tasks")
      .set("Origin", "http://localhost:5173")
      .send({ name: "From the app", priority: "Low" });
    expect(allowed.status).toBe(201);

    const previous = process.env.APP_BASE_URL;
    process.env.APP_BASE_URL = "https://dash4devs.vercel.app";
    try {
      const own = await agent
        .post("/api/tasks")
        .set("Host", "127.0.0.1:5050")
        .set("Origin", "http://127.0.0.1:5050")
        .send({ name: "From this host", priority: "High" });
      expect(own.status).not.toBe(403);
    } finally {
      if (previous === undefined) delete process.env.APP_BASE_URL;
      else process.env.APP_BASE_URL = previous;
    }
  });
});

function BufferKey(): Buffer {
  const encoded = process.env.TOKEN_ENCRYPTION_KEY ?? "";
  return Buffer.from(encoded, "base64");
}
