import { createClient } from "@supabase/supabase-js";
import { env } from "./env.js";

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = env;

/** Supabase Storage, or null without keys. */
export const storage =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      }).storage
    : null;
