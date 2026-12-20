import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken, loadTokenKey } from "./tokenCrypto.js";

const key = Buffer.alloc(32, 4);
const aad = "user-1:github";

function flip(stored: string, part: number): string {
  const pieces = stored.split(".");
  const bytes = Buffer.from(pieces[part] ?? "", "base64");
  bytes[0] = (bytes[0] ?? 0) ^ 0xff;
  pieces[part] = bytes.toString("base64");
  return pieces.join(".");
}

describe("token encryption", () => {
  it("round-trips a token bound to a user and provider", () => {
    const plaintext = "gho_example_token_π";
    const encrypted = encryptToken(plaintext, aad, key);
    expect(encrypted.keyVersion).toBe(1);
    expect(encrypted.stored.startsWith("v1.")).toBe(true);
    expect(encrypted.stored).not.toContain(plaintext);
    expect(decryptToken(encrypted.stored, aad, key)).toBe(plaintext);

    const again = encryptToken(plaintext, aad, key);
    expect(again.stored).not.toBe(encrypted.stored);

    const empty = encryptToken("", aad, key);
    expect(decryptToken(empty.stored, aad, key)).toBe("");
  });

  it("rejects a tampered ciphertext, tag, or IV", () => {
    const { stored } = encryptToken("token", aad, key);
    expect(() => decryptToken(flip(stored, 3), aad, key)).toThrow(/could not be decrypted/);
    expect(() => decryptToken(flip(stored, 2), aad, key)).toThrow(/could not be decrypted/);
    expect(() => decryptToken(flip(stored, 1), aad, key)).toThrow(/could not be decrypted/);
  });

  it("rejects a wrong key", () => {
    const { stored } = encryptToken("token", aad, key);
    const other = Buffer.alloc(32, 5);
    expect(() => decryptToken(stored, aad, other)).toThrow(/could not be decrypted/);
  });

  it("rejects a ciphertext copied onto another user or provider", () => {
    const { stored } = encryptToken("token", aad, key);
    expect(() => decryptToken(stored, "user-2:github", key)).toThrow(/could not be decrypted/);
    expect(() => decryptToken(stored, "user-1:google", key)).toThrow(/could not be decrypted/);
  });

  it("rejects an unknown key version", () => {
    const { stored } = encryptToken("token", aad, key);
    expect(() => decryptToken(stored.replace(/^v1\./, "v9."), aad, key)).toThrow(
      /Unknown token key version/,
    );
  });

  it("rejects a TOKEN_ENCRYPTION_KEY that is not 32 bytes of base64", () => {
    expect(() => loadTokenKey("")).toThrow(/TOKEN_ENCRYPTION_KEY/);
    expect(() => loadTokenKey("not base64 !!!")).toThrow(/TOKEN_ENCRYPTION_KEY/);
    expect(() => loadTokenKey(Buffer.alloc(16, 1).toString("base64"))).toThrow(
      /TOKEN_ENCRYPTION_KEY/,
    );
    expect(() => loadTokenKey(Buffer.alloc(31, 1).toString("base64"))).toThrow(
      /TOKEN_ENCRYPTION_KEY/,
    );
    expect(loadTokenKey(Buffer.alloc(32, 1).toString("base64"))).toHaveLength(32);
  });
});
