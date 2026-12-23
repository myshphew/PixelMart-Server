import { config } from "dotenv";
import { z } from "zod";

config({ quiet: true });

/** Optional keys. The feature that needs one says so when it is used. */
const optional = z.string().transform((value) => value || undefined).optional();

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  // Browsers send origins without a slash at the end, so drop it here too.
  CLIENT_URL: z
    .url()
    .default("http://localhost:3000")
    .transform((url) => new URL(url).origin),
  MONGODB_URI: z.string("is missing").min(1, "is missing"),
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: optional.transform((name) => name ?? "gemini-3.5-flash-lite"),
  GEMINI_BACKUP_MODEL: optional.transform(
    (name) => name ?? "gemini-3.1-flash-lite",
  ),
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  SUPABASE_URL: optional,
  SUPABASE_SERVICE_ROLE_KEY: optional,
  STORAGE_BUCKET: optional,
  IMAGE_BUCKET: optional.transform((name) => name ?? "product-images"),
});

const result = schema.safeParse(process.env);

if (!result.success) {
  // Names only: the values may be secret.
  const problems = result.error.issues.map(
    ({ path, message }) => `  ${path.join(".")}: ${message}`,
  );
  console.error(
    `Check server/.env (see .env.example):\n${problems.join("\n")}`,
  );
  process.exit(1);
}

export const env = result.data;
