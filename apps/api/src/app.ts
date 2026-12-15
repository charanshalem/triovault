import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { csrfProtection } from "./middleware/csrf.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { perfLogger } from "./middleware/perfLogger.js";
import { apiRateLimiter } from "./middleware/rateLimit.js";
import { analyticsRouter } from "./routes/analytics.js";
import { authRouter } from "./routes/auth.js";
import { favoritesRouter } from "./routes/favorites.js";
import { filesRouter } from "./routes/files.js";
import { foldersRouter } from "./routes/folders.js";
import { healthRouter } from "./routes/health.js";
import { membersRouter } from "./routes/members.js";
import { preferencesRouter } from "./routes/preferences.js";
import { searchRouter } from "./routes/search.js";
import { sharesRouter } from "./routes/shares.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    })
  );

  app.use(compression());
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use(perfLogger);
  app.use("/api", apiRateLimiter);
  app.use(csrfProtection);

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/folders", foldersRouter);
  app.use("/api/files", filesRouter);
  app.use("/api/search", searchRouter);
  app.use("/api/favorites", favoritesRouter);
  app.use("/api/shares", sharesRouter);
  app.use("/api/members", membersRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/preferences", preferencesRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Endpoint not found" },
    });
  });

  app.use(errorHandler);

  return app;
}
