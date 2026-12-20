import { ConnectionModel } from "../models/Connection.js";
import { UserModel } from "../models/User.js";
import { toPublicUser } from "./publicUser.js";
import type { Provider, PublicUser } from "./types.js";

export interface ProviderProfile {
  provider: Provider;
  providerId: string;
  email?: string;
  emailVerified?: boolean;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
}

export type LinkResult =
  | { ok: true; user: PublicUser }
  | { ok: false; code: "identity_in_use" | "provider_already_linked" };

export type UnlinkResult = { ok: true } | { ok: false; code: "last_identity" | "not_found" };

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function sameUser(user: { _id: { equals(id: unknown): boolean } }, userId: string): boolean {
  return user._id.equals(userId);
}

function displayNameFor(profile: ProviderProfile): string {
  const name = profile.displayName?.trim();
  if (name) return name;
  const username = profile.username?.trim();
  if (username) return username;
  const email = profile.email?.trim();
  if (email) return email;
  return profile.provider === "github" ? "GitHub user" : "Google user";
}

function identityFrom(profile: ProviderProfile) {
  return {
    provider: profile.provider,
    providerId: profile.providerId,
    email: profile.email,
    emailVerified: profile.emailVerified,
    username: profile.username,
    linkedAt: new Date(),
  };
}

async function findByIdentity(profile: Pick<ProviderProfile, "provider" | "providerId">) {
  // $elemMatch keeps provider and providerId on the same identity. Separate
  // dotted conditions can match two different elements of the array.
  return UserModel.findOne({
    identities: {
      $elemMatch: { provider: profile.provider, providerId: profile.providerId },
    },
  });
}

/**
 * Sign-in, including a sign-in that happens while another user is already
 * logged in. An existing identity logs in as that user. An unknown identity
 * creates a new user. Email is never used to find or merge users.
 */
export async function signInWithIdentity(profile: ProviderProfile): Promise<PublicUser> {
  const existing = await findByIdentity(profile);
  if (existing) return toPublicUser(existing);

  try {
    const created = await UserModel.create({
      displayName: displayNameFor(profile),
      avatarUrl: profile.avatarUrl,
      identities: [identityFrom(profile)],
    });
    return toPublicUser(created);
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const raced = await findByIdentity(profile);
    if (raced) return toPublicUser(raced);
    throw error;
  }
}

/**
 * Link routes only. Unknown identity is added to `userId`. The same identity
 * already on that user is a no-op. An identity owned by someone else is
 * `identity_in_use`. A second account of a provider the user already has is
 * `provider_already_linked`. Nothing is written on either refusal.
 */
export async function linkIdentity(userId: string, profile: ProviderProfile): Promise<LinkResult> {
  const owner = await findByIdentity(profile);
  if (owner) {
    if (sameUser(owner, userId)) return { ok: true, user: toPublicUser(owner) };
    return { ok: false, code: "identity_in_use" };
  }

  const current = await UserModel.findById(userId);
  if (!current) {
    throw new Error("Signed-in user was not found");
  }
  if (current.identities.some((identity) => identity.provider === profile.provider)) {
    return { ok: false, code: "provider_already_linked" };
  }

  current.identities.push(identityFrom(profile));
  if (!current.avatarUrl && profile.avatarUrl) {
    current.avatarUrl = profile.avatarUrl;
  }

  try {
    await current.save();
    return { ok: true, user: toPublicUser(current) };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const raced = await findByIdentity(profile);
    if (raced && sameUser(raced, userId)) return { ok: true, user: toPublicUser(raced) };
    if (raced) return { ok: false, code: "identity_in_use" };
    throw error;
  }
}

/**
 * Removes the identity and that provider's Connection. The last identity stays.
 * The update requires a second identity, so two concurrent unlinks cannot both
 * succeed and leave the user with none.
 */
export async function unlinkIdentity(userId: string, provider: Provider): Promise<UnlinkResult> {
  const updated = await UserModel.findOneAndUpdate(
    {
      _id: userId,
      "identities.1": { $exists: true },
      "identities.provider": provider,
    },
    { $pull: { identities: { provider } } },
    { returnDocument: "after" },
  );
  if (updated) {
    await ConnectionModel.deleteOne({ userId: updated._id, provider });
    return { ok: true };
  }

  const user = await UserModel.findById(userId);
  if (!user) return { ok: false, code: "not_found" };
  const hasProvider = user.identities.some((identity) => identity.provider === provider);
  if (!hasProvider) return { ok: false, code: "not_found" };
  return { ok: false, code: "last_identity" };
}
