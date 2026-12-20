import { ApiError } from "./tasks";

export interface Providers {
  github: boolean;
  google: boolean;
}

export interface AuthIdentity {
  provider: "github" | "google";
  email?: string;
  username?: string;
  linkedAt: string;
}

export interface AuthUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  identities: AuthIdentity[];
}

export interface MeResult {
  user: AuthUser | null;
  providers: Providers;
}

const emptyProviders: Providers = { github: false, google: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readProviders(body: unknown): Providers {
  if (!isRecord(body) || !isRecord(body.providers)) return emptyProviders;
  return {
    github: body.providers.github === true,
    google: body.providers.google === true,
  };
}

function isIdentity(value: unknown): value is AuthIdentity {
  if (!isRecord(value)) return false;
  return (
    (value.provider === "github" || value.provider === "google") &&
    typeof value.linkedAt === "string"
  );
}

function isUser(value: unknown): value is AuthUser {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.displayName === "string" &&
    (value.avatarUrl === null || typeof value.avatarUrl === "string") &&
    Array.isArray(value.identities) &&
    value.identities.every(isIdentity)
  );
}

async function errorFrom(response: Response, body: unknown): Promise<ApiError> {
  const message =
    isRecord(body) && typeof body.error === "string" && body.error.trim() !== ""
      ? body.error
      : response.statusText || `Request failed with status ${response.status}`;
  return new ApiError(message, response.status);
}

export async function getMe(): Promise<MeResult> {
  const response = await fetch("/api/auth/me", { credentials: "same-origin" });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const providers = readProviders(body);
  if (response.status === 401) return { user: null, providers };
  if (!response.ok) throw await errorFrom(response, body);
  if (!isUser(isRecord(body) ? body.user : null)) {
    throw new ApiError("Unexpected sign-in response", response.status);
  }
  return { user: isRecord(body) && isUser(body.user) ? body.user : null, providers };
}

export async function logout(): Promise<void> {
  const response = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });
  if (response.ok) return;
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  throw await errorFrom(response, body);
}

export async function listConnections(): Promise<AuthIdentity[]> {
  const response = await fetch("/api/auth/connections", { credentials: "same-origin" });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) throw await errorFrom(response, body);
  if (!isRecord(body) || !Array.isArray(body.connections) || !body.connections.every(isIdentity)) {
    throw new ApiError("Unexpected connections response", response.status);
  }
  return body.connections;
}

export async function unlinkConnection(provider: string): Promise<void> {
  const response = await fetch(`/api/auth/connections/${encodeURIComponent(provider)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (response.ok) return;
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  throw await errorFrom(response, body);
}
