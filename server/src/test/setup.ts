import { Buffer } from "node:buffer";

// Existing suites call getConfig() and createApp() without auth variables.
// These stand-ins are test-only. A real server/.env is not overridden when it
// already supplies a long enough secret and a key.
const sessionSecret = process.env.SESSION_SECRET?.trim() ?? "";
if (sessionSecret.length < 32) {
  process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef";
}

const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY?.trim() ?? "";
if (encryptionKey.length === 0) {
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
}
