import type { NextFunction, Request, Response } from "express";
import { getConfig } from "../config.js";

const WRITE_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/**
 * SameSite=Lax is the main defense. This rejects cookie-authenticated writes
 * when the browser sends an Origin that is neither this deployment nor the
 * request's own origin (the Vite proxy's host, for example). Missing Origin
 * (curl, supertest) is allowed.
 */
export function csrfOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!WRITE_METHODS.has(req.method)) {
    next();
    return;
  }
  const path = (req.originalUrl.split("?")[0] ?? "").replace(/\/+$/, "") || "/";
  if (path !== "/api" && !path.startsWith("/api/")) {
    next();
    return;
  }
  const header = req.get("origin");
  if (!header) {
    next();
    return;
  }
  const presented = originOf(header);
  const own = requestOrigin(req);
  const allowed = originOf(getConfig().appBaseUrl);
  if (presented && (presented === allowed || (own !== null && presented === own))) {
    next();
    return;
  }
  res.status(403).json({ error: "Forbidden" });
}

function requestOrigin(req: Request): string | null {
  const host = req.get("host");
  if (!host) return null;
  return originOf(`${req.protocol}://${host}`);
}

function originOf(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}
