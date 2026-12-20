import passport from "passport";
import { Strategy as GitHubStrategy } from "passport-github2";
import type { StrategyOptionsWithRequest as GitHubOptions } from "passport-github2";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import type { Request } from "express";
import mongoose from "mongoose";
import { getConfig } from "../config.js";
import { UserModel } from "../models/User.js";
import { toPublicUser } from "./publicUser.js";
import type { Provider } from "./types.js";

const GITHUB_SCOPES = ["read:user", "user:email"];
const GOOGLE_SCOPES = ["openid", "email", "profile"];

export interface OAuthAccount {
  profile: {
    provider: Provider;
    providerId: string;
    email?: string;
    emailVerified?: boolean;
    username?: string;
    displayName?: string;
    avatarUrl?: string;
  };
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scopes: string[];
}

interface LooseProfile {
  id?: string | number;
  displayName?: string;
  username?: string;
  emails?: Array<{ value?: string; verified?: boolean } | undefined>;
  photos?: Array<{ value?: string } | undefined>;
  _json?: {
    email?: string;
    email_verified?: boolean;
    login?: string;
    name?: string;
    avatar_url?: string;
    picture?: string;
  };
}

interface TokenParams {
  expires_in?: number | string;
  scope?: string | string[];
}

type VerifyDone = (err: unknown, user?: Express.User) => void;

let serializersReady = false;

export function configurePassport(): void {
  if (!serializersReady) {
    passport.serializeUser((user: Express.User, done) => {
      done(null, user.id);
    });
    passport.deserializeUser((id: unknown, done) => {
      void loadUser(id, done);
    });
    serializersReady = true;
  }
  registerStrategies();
}

async function loadUser(
  id: unknown,
  done: (err: unknown, user?: Express.User | false) => void,
): Promise<void> {
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    done(null, false);
    return;
  }
  try {
    const user = await UserModel.findById(id);
    // A deleted user is logged out rather than failing every request.
    if (!user) {
      done(null, false);
      return;
    }
    done(null, toPublicUser(user));
  } catch (error) {
    done(error);
  }
}

function registerStrategies(): void {
  const config = getConfig();
  if (config.github) {
    // GitHub's published OAuth app docs accept PKCE (S256) on the web flow.
    // The GitHub strategy typings narrow `state` to a string; passport-oauth2
    // treats `state: true` as "store the state in the session".
    const options = {
      clientID: config.github.clientId,
      clientSecret: config.github.clientSecret,
      callbackURL: callbackUrl("github"),
      scope: GITHUB_SCOPES,
      state: true,
      pkce: true,
      passReqToCallback: true,
      userAgent: "Dash4Devs",
    } as unknown as GitHubOptions;
    passport.use(new GitHubStrategy(options, verify("github", GITHUB_SCOPES)));
  } else {
    passport.unuse("github");
  }
  if (config.google) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: config.google.clientId,
          clientSecret: config.google.clientSecret,
          callbackURL: callbackUrl("google"),
          scope: GOOGLE_SCOPES,
          state: true,
          pkce: true,
          passReqToCallback: true,
        },
        verify("google", GOOGLE_SCOPES),
      ),
    );
  } else {
    passport.unuse("google");
  }
}

export function callbackUrl(provider: Provider): string {
  return `${getConfig().appBaseUrl}/api/auth/${provider}/callback`;
}

export function scopesFor(provider: Provider): string[] {
  return provider === "github" ? GITHUB_SCOPES : GOOGLE_SCOPES;
}

export function isOAuthAccount(value: unknown): value is OAuthAccount {
  if (typeof value !== "object" || value === null) return false;
  if (!("accessToken" in value) || typeof value.accessToken !== "string") return false;
  if (!("profile" in value) || typeof value.profile !== "object" || value.profile === null) {
    return false;
  }
  return "providerId" in value.profile && typeof value.profile.providerId === "string";
}

function verify(provider: Provider, scopes: string[]) {
  return function verifyCallback(
    _req: Request,
    accessToken: string,
    refreshToken: string,
    params: TokenParams,
    profile: LooseProfile,
    done: VerifyDone,
  ): void {
    try {
      if (!accessToken) {
        done(new Error("Provider did not return an access token"));
        return;
      }
      const account = normalizeAccount(provider, scopes, accessToken, refreshToken, params, profile);
      done(null, account as unknown as Express.User);
    } catch (error) {
      done(error);
    }
  };
}

function normalizeAccount(
  provider: Provider,
  scopes: string[],
  accessToken: string,
  refreshToken: string,
  params: TokenParams,
  profile: LooseProfile,
): OAuthAccount {
  const providerId = profile.id === undefined || profile.id === null ? "" : String(profile.id).trim();
  if (!providerId) {
    throw new Error("Provider profile did not include an id");
  }
  const refresh = typeof refreshToken === "string" ? refreshToken.trim() : "";
  const email = primaryEmail(profile);
  const username = firstText(profile.username, profile._json?.login);
  const displayName = firstText(profile.displayName, profile._json?.name);
  const avatarUrl = firstText(
    profile.photos?.[0]?.value,
    profile._json?.avatar_url,
    profile._json?.picture,
  );
  return {
    profile: {
      provider,
      providerId,
      email: email.email,
      emailVerified: email.emailVerified,
      username,
      displayName,
      avatarUrl,
    },
    accessToken,
    refreshToken: refresh.length > 0 ? refresh : undefined,
    expiresAt: expiresAtFrom(params),
    scopes: scopesFrom(params, scopes),
  };
}

function primaryEmail(profile: LooseProfile): { email?: string; emailVerified?: boolean } {
  const emails = profile.emails ?? [];
  const verified = emails.find((entry) => entry?.value && entry.verified);
  const first = emails.find((entry) => entry?.value);
  const chosen = verified ?? first;
  if (chosen?.value) {
    return {
      email: chosen.value,
      emailVerified: typeof chosen.verified === "boolean" ? chosen.verified : undefined,
    };
  }
  const jsonEmail = profile._json?.email?.trim();
  if (jsonEmail) {
    return {
      email: jsonEmail,
      emailVerified:
        typeof profile._json?.email_verified === "boolean" ? profile._json.email_verified : undefined,
    };
  }
  return {};
}

function firstText(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function scopesFrom(params: TokenParams, fallback: string[]): string[] {
  const scope = params?.scope;
  if (typeof scope === "string") {
    const parts = scope.split(/[,\s]+/).filter((part) => part.length > 0);
    if (parts.length > 0) return parts;
  }
  if (Array.isArray(scope)) {
    const parts = scope.map((part) => String(part).trim()).filter((part) => part.length > 0);
    if (parts.length > 0) return parts;
  }
  return fallback;
}

function expiresAtFrom(params: TokenParams): Date | undefined {
  const raw = params?.expires_in;
  const seconds = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return new Date(Date.now() + seconds * 1000);
}
