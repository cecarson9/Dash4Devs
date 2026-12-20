import mongoose from "mongoose";
import { getConfig } from "./config.js";

type MongooseCache = {
  promise?: Promise<typeof mongoose>;
  /** True while `mongoose.connect` has been started and has not settled. */
  inflight?: boolean;
};

const globalForMongoose = globalThis as typeof globalThis & {
  __dash4devsMongoose?: MongooseCache;
};

function cache(): MongooseCache {
  return (globalForMongoose.__dash4devsMongoose ??= {});
}

/**
 * One Mongoose client per warm instance. The promise lives on `globalThis`
 * so a later invocation in the same instance reuses it instead of opening
 * another pool. A failed connect is dropped so the next call can retry.
 * Local `npm run dev` uses this same helper before `app.listen`.
 */
export function connectDb(): Promise<typeof mongoose> {
  const slot = cache();
  const state = mongoose.connection.readyState;
  // Tests open the default connection with mongoose.connect before createApp.
  // Reuse that client instead of calling connect again.
  if (state === 1) {
    slot.inflight = false;
    slot.promise ??= Promise.resolve(mongoose);
    return slot.promise;
  }
  if (slot.promise && (slot.inflight || state === 2)) {
    return slot.promise;
  }

  const { mongodbUri, dbName } = getConfig();
  slot.inflight = true;
  const connecting = mongoose.connect(mongodbUri, { dbName }).then(
    (connected) => {
      slot.inflight = false;
      return connected;
    },
    (error: unknown) => {
      slot.inflight = false;
      if (slot.promise === connecting) slot.promise = undefined;
      throw error;
    },
  );
  slot.promise = connecting;
  return connecting;
}
