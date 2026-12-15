import type { Request, Response, NextFunction } from "express";
import { CSRF_COOKIE_NAME, env } from "../config/env.js";
import { safeCompare } from "../utils/crypto.js";
import { ForbiddenError } from "../utils/errors.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  // Allow unauthenticated auth endpoints (login, bootstrap, accept-invite)
  // while still verifying Origin in production
  const origin = req.headers.origin;
  if (origin && origin !== env.FRONTEND_URL && env.NODE_ENV === "production") {
    return next(new ForbiddenError("Cross-origin request blocked"));
  }

  if (req.path.startsWith("/api/auth/login") || req.path.startsWith("/api/auth/bootstrap") || req.path.startsWith("/api/auth/accept-invite")) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
  const headerToken = req.headers["x-csrf-token"] as string | undefined;

  if (!cookieToken || !headerToken || !safeCompare(cookieToken, headerToken)) {
    return next(new ForbiddenError("Invalid or missing CSRF token"));
  }

  next();
}
