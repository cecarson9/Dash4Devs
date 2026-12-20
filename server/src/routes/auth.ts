import { Router, type NextFunction, type Request, type Response } from "express";
import passport from "passport";
import { getConfig } from "../config.js";
import { linkIdentity, signInWithIdentity, unlinkIdentity } from "../auth/identities.js";
import { isOAuthAccount, scopesFor, type OAuthAccount } from "../auth/passport.js";
import { saveProviderToken } from "../auth/tokens.js";
import { isProvider, providerLabel, type Provider } from "../auth/types.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { SESSION_COOKIE } from "../session.js";

const router = Router();

type AuthErrorCode =
  | "access_denied"
  | "state_mismatch"
  | "identity_in_use"
  | "provider_already_linked"
  | "oauth_failed";

router.get("/github", begin("github", "login"));
router.get("/google", begin("google", "login"));
router.post("/github/link", begin("github", "link"));
router.post("/google/link", begin("google", "link"));
router.get("/github/callback", callback("github"));
router.get("/google/callback", callback("google"));

router.post("/logout", (req, res, next) => {
  const cookie = sessionCookie();
  req.session.destroy((err) => {
    if (err) {
      next(err);
      return;
    }
    res.clearCookie(cookie.name, cookie.options);
    res.status(204).end();
  });
});

router.get("/me", (req, res) => {
  const providers = providerFlags();
  if (!req.user) {
    res.status(401).json({ error: "Not signed in", providers });
    return;
  }
  res.status(200).json({ user: req.user, providers });
});

router.get("/connections", requireAuth, (req, res) => {
  res.status(200).json({ connections: req.user?.identities ?? [] });
});

router.delete("/connections/:provider", requireAuth, async (req, res, next) => {
  const providerParam = routeParam(req.params.provider);
  if (!isProvider(providerParam)) {
    res.status(404).json({ error: "Connection not found" });
    return;
  }
  try {
    const result = await unlinkIdentity(req.user?.id ?? "", providerParam);
    if (!result.ok && result.code === "last_identity") {
      res.status(409).json({
        error: "Cannot remove the last sign-in method",
        code: "last_identity",
      });
      return;
    }
    if (!result.ok) {
      res.status(404).json({ error: "Connection not found" });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

function begin(provider: Provider, mode: "login" | "link") {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!providerConfigured(provider)) {
      res.status(503).json({ error: `${providerLabel(provider)} sign-in is not configured` });
      return;
    }
    if (mode === "link") {
      if (!req.user) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      // Link starts with POST so csrfOrigin can reject a cross-site form.
      // The callback still links only when the session user is this id.
      req.session.authLink = { mode: "link", userId: req.user.id };
    } else {
      delete req.session.authLink;
    }
    passport.authenticate(provider, { scope: scopesFor(provider) })(req, res, next);
  };
}

function callback(provider: Provider) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!providerConfigured(provider)) {
      res.status(503).json({ error: `${providerLabel(provider)} sign-in is not configured` });
      return;
    }
    const hasCode = typeof req.query.code === "string" && req.query.code.length > 0;
    const hasError = typeof req.query.error === "string" && req.query.error.length > 0;
    if (!hasCode && !hasError) {
      const intent = consumeLinkIntent(req);
      void finishFailure(req, res, next, "oauth_failed", intent ? "link" : "login");
      return;
    }
    passport.authenticate(
      provider,
      (err: unknown, account: unknown, info: unknown) => {
        void finish(req, res, next, provider, err, account, info);
      },
    )(req, res, next);
  };
}

async function finish(
  req: Request,
  res: Response,
  next: NextFunction,
  provider: Provider,
  err: unknown,
  account: unknown,
  info: unknown,
): Promise<void> {
  // Read the link flag before req.login. Passport 0.7 regenerates the session
  // inside login, which drops everything stored on the previous session.
  const intent = consumeLinkIntent(req);
  const mode = intent ? "link" : "login";
  try {
    if (err || !isOAuthAccount(account)) {
      logOAuthFailure(provider, err);
      await finishFailure(req, res, next, failureCode(req, info), mode);
      return;
    }
    if (intent && req.user?.id !== intent.userId) {
      await finishFailure(req, res, next, "oauth_failed", req.user ? "link" : "login");
      return;
    }

    const user = await resolveUser(intent, account);
    if ("error" in user) {
      await finishFailure(req, res, next, user.error, "link");
      return;
    }

    await saveProviderToken({
      userId: user.id,
      provider,
      accessToken: account.accessToken,
      refreshToken: account.refreshToken,
      expiresAt: account.expiresAt,
      scopes: account.scopes,
    });

    await login(req, user);
    // Passport saves the regenerated session, and this save makes the write
    // finish before the browser follows the redirect to GET /api/auth/me.
    await saveSession(req);
    res.redirect(302, mode === "link" ? "/settings/connections" : "/");
  } catch (error) {
    logOAuthFailure(provider, error);
    if (res.headersSent) {
      next(error);
      return;
    }
    await finishFailure(req, res, next, "oauth_failed", mode);
  }
}

async function resolveUser(
  intent: { userId: string } | null,
  account: OAuthAccount,
): Promise<{ error: AuthErrorCode } | Express.User> {
  if (!intent) return signInWithIdentity(account.profile);
  const linked = await linkIdentity(intent.userId, account.profile);
  if (!linked.ok) return { error: linked.code };
  return linked.user;
}

function consumeLinkIntent(req: Request): { userId: string } | null {
  const intent = req.session.authLink;
  delete req.session.authLink;
  if (!intent || intent.mode !== "link" || !intent.userId) return null;
  return { userId: intent.userId };
}

async function finishFailure(
  req: Request,
  res: Response,
  next: NextFunction,
  code: AuthErrorCode,
  mode: "login" | "link" = "login",
): Promise<void> {
  try {
    await saveSession(req);
  } catch (error) {
    next(error);
    return;
  }
  const path = mode === "link" ? "/settings/connections" : "/login";
  res.redirect(302, `${path}?error=${code}`);
}

function failureCode(req: Request, info: unknown): AuthErrorCode {
  if (req.query.error === "access_denied") return "access_denied";
  const message = infoMessage(info);
  if (/state/i.test(message)) return "state_mismatch";
  if (typeof req.query.code === "string" && typeof req.query.state !== "string") {
    return "state_mismatch";
  }
  return "oauth_failed";
}

function infoMessage(info: unknown): string {
  if (typeof info === "string") return info;
  if (info && typeof info === "object" && "message" in info && typeof info.message === "string") {
    return info.message;
  }
  return "";
}

function logOAuthFailure(provider: Provider, error: unknown): void {
  if (!error) return;
  console.error(`OAuth ${provider} callback failed: ${describeOAuthError(error)}`);
}

function describeOAuthError(error: unknown): string {
  if (!(error instanceof Error)) return "Error";
  const parts = [error.name];
  if (error.message) parts.push(redactSecrets(error.message));
  const status = errorField(error, "status");
  if (status) parts.push(`status=${status}`);
  const code = errorField(error, "code");
  if (code) parts.push(`code=${code}`);
  return parts.join(" ");
}

function errorField(error: Error, key: "status" | "code"): string | null {
  if (!(key in error)) return null;
  const value = (error as Error & { status?: unknown; code?: unknown })[key];
  if (typeof value === "number" || typeof value === "string") return String(value);
  return null;
}

function redactSecrets(message: string): string {
  return message.replace(
    /\b(access_token|refresh_token|id_token|client_secret|code)=([^\s&]+)/gi,
    "$1=[redacted]",
  );
}

function providerConfigured(provider: Provider): boolean {
  const config = getConfig();
  return provider === "github" ? config.github !== null : config.google !== null;
}

function providerFlags(): { github: boolean; google: boolean } {
  const config = getConfig();
  return { github: config.github !== null, google: config.google !== null };
}

function login(req: Request, user: Express.User): Promise<void> {
  return new Promise((resolve, reject) => {
    req.login(user, (err) => (err ? reject(err) : resolve()));
  });
}

function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });
}

function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function sessionCookie(): {
  name: string;
  options: { path: string; httpOnly: boolean; sameSite: "lax"; secure: boolean };
} {
  const secure = getConfig().appBaseUrl.startsWith("https://");
  return {
    name: SESSION_COOKIE,
    options: { path: "/", httpOnly: true, sameSite: "lax", secure },
  };
}

export default router;
