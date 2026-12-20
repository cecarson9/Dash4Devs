import { MongoStore } from "connect-mongo";
import session from "express-session";
import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { getConfig } from "./config.js";
import { connectDb } from "./db.js";

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

export const SESSION_COOKIE = "d4d.sid";

type SessionCache = {
  store?: MongoStore;
  /** Client the cached store resolved. A new Mongoose client needs a new store. */
  client?: object;
};

const globalForSessions = globalThis as typeof globalThis & {
  __dash4devsSession?: SessionCache;
};

function cache(): SessionCache {
  return (globalForSessions.__dash4devsSession ??= {});
}

// Tests call mongoose.disconnect() between files. Drop the store so the next
// app does not keep writing sessions through the closed client.
mongoose.connection.on("close", () => {
  const slot = cache();
  slot.store = undefined;
  slot.client = undefined;
});

export function sessionCookieOptions(): {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: getConfig().appBaseUrl.startsWith("https://"),
    path: "/",
    maxAge: FOURTEEN_DAYS_MS,
  };
}

/**
 * One connect-mongo store per warm instance. The client promise goes through
 * connectDb(), so preview sessions land in dash4devs_preview and production
 * sessions in dash4devs, on the same pool Mongoose already opened.
 * connect-mongo's default TTL index on `expires` removes expired sessions.
 */
export function getSessionStore(): MongoStore {
  const slot = cache();
  if (slot.store && !slot.client) return slot.store;
  if (slot.store && slot.client && mongoose.connection.readyState === 1) {
    if (slot.client === mongoose.connection.getClient()) return slot.store;
  }

  const { dbName } = getConfig();
  const holder: { store?: MongoStore } = {};
  const clientPromise = connectDb()
    .then((connected) => {
      const client = connected.connection.getClient();
      cache().client = client;
      // Mongoose bundles its own mongodb driver. connect-mongo types a
      // different copy of MongoClient; the runtime client is the same driver.
      return client as unknown as Awaited<
        NonNullable<Parameters<typeof MongoStore.create>[0]["clientPromise"]>
      >;
    })
    .catch((error: unknown) => {
      // A failed cold start must not leave this store cached with no client.
      const current = cache();
      if (current.store === holder.store) {
        current.store = undefined;
        current.client = undefined;
      }
      throw error;
    });
  const store = MongoStore.create({
    clientPromise,
    dbName,
    collectionName: "sessions",
  });
  holder.store = store;
  slot.store = store;
  slot.client = undefined;
  return store;
}

export function sessionMiddleware(): RequestHandler {
  return session({
    name: SESSION_COOKIE,
    secret: getConfig().sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: getSessionStore(),
    cookie: sessionCookieOptions(),
  });
}
