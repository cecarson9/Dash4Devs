import type { Provider, PublicIdentity, PublicUser } from "./types.js";

interface IdentitySource {
  provider: Provider;
  email?: string | null;
  username?: string | null;
  linkedAt: Date;
}

export function toPublicUser(user: {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  identities: IdentitySource[];
}): PublicUser {
  return {
    id: user.id,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl?.trim() ? user.avatarUrl : null,
    identities: user.identities.map((identity) => toPublicIdentity(identity)),
  };
}

function toPublicIdentity(identity: IdentitySource): PublicIdentity {
  const pub: PublicIdentity = {
    provider: identity.provider,
    linkedAt: identity.linkedAt.toISOString(),
  };
  if (identity.email) pub.email = identity.email;
  if (identity.username) pub.username = identity.username;
  return pub;
}
