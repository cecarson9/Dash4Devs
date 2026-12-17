export const PROVIDERS = ["github", "google"] as const;
export type Provider = (typeof PROVIDERS)[number];

export function isProvider(value: string): value is Provider {
  return (PROVIDERS as readonly string[]).includes(value);
}

export function providerLabel(provider: Provider): string {
  return provider === "github" ? "GitHub" : "Google";
}

export interface PublicIdentity {
  provider: Provider;
  email?: string;
  username?: string;
  linkedAt: string;
}

declare global {
  // Passport stores this object on req.user. It never includes provider tokens.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface User {
      id: string;
      displayName: string;
      avatarUrl: string | null;
      identities: PublicIdentity[];
    }
  }
}

export type PublicUser = Express.User;

declare module "express-session" {
  interface SessionData {
    authLink?: {
      mode: "link";
      userId: string;
    };
  }
}
