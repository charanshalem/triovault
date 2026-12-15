import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),
  COOKIE_DOMAIN: z.string().optional(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),

  R2_ACCOUNT_ID: z.string().default(""),
  R2_ACCESS_KEY_ID: z.string().default(""),
  R2_SECRET_ACCESS_KEY: z.string().default(""),
  R2_BUCKET_NAME: z.string().default("triovault-private"),
  R2_ENDPOINT: z.string().default(""),
  R2_PRESIGNED_UPLOAD_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  R2_PRESIGNED_DOWNLOAD_TTL_SECONDS: z.coerce.number().int().positive().default(300),

  MAX_FILE_SIZE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024 * 1024),
  DEFAULT_MEMBER_QUOTA_BYTES: z.coerce.number().int().positive().default(50 * 1024 * 1024 * 1024),
  TRASH_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  INVITE_TTL_HOURS: z.coerce.number().int().positive().default(48),
});

function loadEnv() {
  if (process.env.NODE_ENV === "test") {
    return envSchema.parse({
      DATABASE_URL: "postgresql://test:test@localhost:5432/triovault_test",
      SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars-long",
      ...process.env,
    });
  }
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment configuration");
  }
  return parsed.data;
}

export const env = loadEnv();
export const SESSION_COOKIE_NAME = "triovault_session";
export const CSRF_COOKIE_NAME = "triovault_csrf";
export const MAX_AUTHORIZED_MEMBERS = 3;
