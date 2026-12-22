import { config } from "dotenv";
import { z } from "zod";

config({ quiet: true });

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_URL: z.url().default("http://localhost:3000"),
  MONGODB_URI: z.string("is missing").min(1, "is missing"),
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
