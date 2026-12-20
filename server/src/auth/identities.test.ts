import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ConnectionModel } from "../models/Connection.js";
import { UserModel } from "../models/User.js";
import { linkIdentity, signInWithIdentity, unlinkIdentity } from "./identities.js";

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  mongoose.set("bufferCommands", false);
  await mongoose.connect(process.env.MONGODB_URI);
  await UserModel.init();
  await ConnectionModel.init();
});

afterEach(async () => {
  await UserModel.deleteMany({});
  await ConnectionModel.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe("identity rules", () => {
  it("creates a user for a new identity and logs in again as that user", async () => {
    const created = await signInWithIdentity({
      provider: "github",
      providerId: "gh-1",
      displayName: "Ada",
      username: "ada",
      email: "ada@example.com",
    });
    expect(created.displayName).toBe("Ada");
    expect(created.identities).toEqual([
      expect.objectContaining({ provider: "github", username: "ada", email: "ada@example.com" }),
    ]);

    const again = await signInWithIdentity({
      provider: "github",
      providerId: "gh-1",
      displayName: "Someone Else",
      email: "other@example.com",
    });
    expect(again.id).toBe(created.id);
    expect(await UserModel.countDocuments()).toBe(1);
  });

  it("does not treat a provider id on a different identity as the same account", async () => {
    const owner = await UserModel.create({
      displayName: "User A",
      identities: [
        { provider: "github", providerId: "id-1", linkedAt: new Date() },
        { provider: "google", providerId: "id-2", linkedAt: new Date() },
      ],
    });

    const signedIn = await signInWithIdentity({
      provider: "github",
      providerId: "id-2",
      displayName: "User B",
    });

    expect(signedIn.id).not.toBe(owner.id);
    expect(await UserModel.countDocuments()).toBe(2);
    expect(signedIn.identities).toEqual([
      expect.objectContaining({ provider: "github" }),
    ]);
  });

  it("does not merge two providers that share an email", async () => {
    const github = await signInWithIdentity({
      provider: "github",
      providerId: "gh-mail",
      email: "shared@example.com",
      displayName: "GitHub Ada",
    });
    const google = await signInWithIdentity({
      provider: "google",
      providerId: "go-mail",
      email: "shared@example.com",
      displayName: "Google Ada",
    });
    expect(google.id).not.toBe(github.id);
    expect(await UserModel.countDocuments()).toBe(2);
  });

  it("links an unknown identity onto the current user", async () => {
    const user = await signInWithIdentity({
      provider: "github",
      providerId: "gh-link",
      displayName: "Ada",
    });
    const linked = await linkIdentity(user.id, {
      provider: "google",
      providerId: "go-link",
      email: "ada@example.com",
      username: "ada",
      displayName: "Ada Google",
    });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.user.identities.map((identity) => identity.provider).sort()).toEqual([
      "github",
      "google",
    ]);

    const again = await linkIdentity(user.id, {
      provider: "google",
      providerId: "go-link",
      displayName: "Ada Google",
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.user.identities).toHaveLength(2);
  });

  it("refuses to link an identity that belongs to someone else", async () => {
    const owner = await signInWithIdentity({
      provider: "google",
      providerId: "go-taken",
      displayName: "Owner",
    });
    const other = await signInWithIdentity({
      provider: "github",
      providerId: "gh-other",
      displayName: "Other",
    });
    const refused = await linkIdentity(other.id, {
      provider: "google",
      providerId: "go-taken",
      displayName: "Owner",
    });
    expect(refused).toEqual({ ok: false, code: "identity_in_use" });
    const freshOwner = await UserModel.findById(owner.id);
    const freshOther = await UserModel.findById(other.id);
    expect(freshOwner?.identities).toHaveLength(1);
    expect(freshOther?.identities).toHaveLength(1);
  });

  it("refuses a second account of a provider the user already has", async () => {
    const user = await signInWithIdentity({
      provider: "github",
      providerId: "gh-first",
      displayName: "Ada",
    });
    const refused = await linkIdentity(user.id, {
      provider: "github",
      providerId: "gh-second",
      displayName: "Ada",
    });
    expect(refused).toEqual({ ok: false, code: "provider_already_linked" });
    expect((await UserModel.findById(user.id))?.identities).toHaveLength(1);
  });

  it("unlinks an identity and its connection, and refuses the last identity", async () => {
    const user = await signInWithIdentity({
      provider: "github",
      providerId: "gh-only",
      displayName: "Ada",
    });
    await linkIdentity(user.id, {
      provider: "google",
      providerId: "go-extra",
      displayName: "Ada",
    });
    await ConnectionModel.create({
      userId: user.id,
      provider: "google",
      accessToken: "stored-google",
      keyVersion: 1,
      scopes: ["email"],
    });

    const removed = await unlinkIdentity(user.id, "google");
    expect(removed).toEqual({ ok: true });
    expect(await ConnectionModel.countDocuments({ provider: "google" })).toBe(0);
    expect((await UserModel.findById(user.id))?.identities).toHaveLength(1);

    await ConnectionModel.create({
      userId: user.id,
      provider: "github",
      accessToken: "stored-github",
      keyVersion: 1,
      scopes: ["read:user"],
    });
    const last = await unlinkIdentity(user.id, "github");
    expect(last).toEqual({ ok: false, code: "last_identity" });
    expect((await UserModel.findById(user.id))?.identities).toHaveLength(1);
    expect(await ConnectionModel.countDocuments({ provider: "github" })).toBe(1);
  });

  it("logs in as the existing user when create hits a duplicate-key race", async () => {
    const existing = await UserModel.create({
      displayName: "Already",
      identities: [
        { provider: "github", providerId: "gh-race", linkedAt: new Date() },
      ],
    });
    const original = UserModel.findOne.bind(UserModel);
    const spy = vi.spyOn(UserModel, "findOne");
    spy.mockImplementation(((filter?: unknown) => original(filter as never)) as typeof UserModel.findOne);
    spy.mockImplementationOnce(() => Promise.resolve(null) as never);
    try {
      const user = await signInWithIdentity({
        provider: "github",
        providerId: "gh-race",
        displayName: "Late",
      });
      expect(user.id).toBe(existing.id);
      expect(await UserModel.countDocuments()).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });
});
