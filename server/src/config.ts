import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const here = path.dirname(fileURLToPath(import.meta.url));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required. Copy server/.env.example to server/.env and set it."),
  SESSION_TTL_HOURS: z.coerce.number().positive().max(24 * 30).default(8),
  // Built web app served by the API in production (same origin, so no CORS needed).
  WEB_DIST_DIR: z.string().default(path.resolve(here, "../../web/dist")),
  // Set to "true" only when running behind a trusted reverse proxy that sets X-Forwarded-For.
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  // Firebase Web API key, used only to send password reset emails. When it is not set, password reset is off.
  FIREBASE_WEB_API_KEY: z.string().min(1).optional(),
  // Firebase service account key, written as one line of base64 text. Without it, Firebase sign-in is off.
  FIREBASE_SERVICE_ACCOUNT_BASE64: z.string().min(1).optional(),
  // Public address of this app, for example https://tracestock-44wb.onrender.com. Firebase's reset page uses it
  // for its Continue button. The domain must also be listed under Authorized domains in Firebase.
  APP_URL: z.url().optional(),
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | undefined;

export function getConfig(): AppConfig {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Invalid environment configuration: ${details}`);
    }
    cached = parsed.data;
  }
  return cached;
}
