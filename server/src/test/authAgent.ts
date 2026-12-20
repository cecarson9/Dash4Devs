import { createHmac, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import request, { type Agent } from "supertest";
import type { Provider } from "../auth/types.js";
import { UserModel } from "../models/User.js";
import { SESSION_COOKIE } from "../session.js";

type App = Parameters<typeof request.agent>[0];

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

interface CookieJar {
  setCookie(cookie: string, domain: string, path: string): void;
}

/**
 * Creates a user and a supertest agent whose session cookie is that user.
 * The session is written straight into the `sessions` collection. Production
 * `createApp()` has no test login route.
 */
export async function signInAs(
  app: App,
  options?: { displayName?: string; provider?: Provider; providerId?: string },
): Promise<{ agent: Agent; userId: string }> {
  const provider = options?.provider ?? "github";
  const user = await UserModel.create({
    displayName: options?.displayName ?? "Test User",
    identities: [
      {
        provider,
        providerId: options?.providerId ?? new mongoose.Types.ObjectId().toString(),
        username: "tester",
        email: "tester@example.com",
        linkedAt: new Date(),
      },
    ],
  });
  const cookie = await mintSessionCookie(user.id);
  const agent = request.agent(app);
  attachSessionCookie(agent, cookie);
  return { agent, userId: user.id };
}

async function mintSessionCookie(userId: string): Promise<string> {
  const secret = process.env.SESSION_SECRET?.trim() ?? "";
  if (secret.length < 32) {
    throw new Error("SESSION_SECRET is required to mint a test session");
  }
  const sid = randomBytes(24).toString("hex");
  const expires = new Date(Date.now() + FOURTEEN_DAYS_MS);
  await mongoose.connection
    .collection<{ _id: string; expires: Date; session: string }>("sessions")
    .insertOne({
    _id: sid,
    expires,
    session: JSON.stringify({
      cookie: {
        originalMaxAge: FOURTEEN_DAYS_MS,
        expires: expires.toISOString(),
        secure: false,
        httpOnly: true,
        path: "/",
        sameSite: "lax",
      },
      passport: { user: userId },
    }),
  });
  const signature = createHmac("sha256", secret).update(sid).digest("base64").replace(/=+$/, "");
  return `s:${sid}.${signature}`;
}

function attachSessionCookie(agent: Agent, value: string): void {
  const jar = (agent as Agent & { jar: CookieJar }).jar;
  const cookie = `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/`;
  // supertest talks to 127.0.0.1; localhost covers a client that uses that host.
  jar.setCookie(cookie, "127.0.0.1", "/");
  jar.setCookie(cookie, "localhost", "/");
}
