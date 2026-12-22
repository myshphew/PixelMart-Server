import { createClient } from "@supabase/supabase-js";
import { ApiError } from "../utils/ApiError.js";
import { env } from "./env.js";

const DOWNLOAD_SECONDS = 60;

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STORAGE_BUCKET } = env;

/** The private bucket with the sellers' files, or null without keys. */
const bucket =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY && STORAGE_BUCKET
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      }).storage.from(STORAGE_BUCKET)
    : null;

/** A link that downloads the file and stops working after a minute. */
export async function createDownloadUrl(fileKey: string, fileName: string) {
  if (!bucket) {
    console.error("Downloads need the SUPABASE_ and STORAGE_ keys in .env");
    throw new ApiError(503, "Downloads aren’t available yet. Try again later.");
  }
  const { data, error } = await bucket.createSignedUrl(
    fileKey,
    DOWNLOAD_SECONDS,
    { download: fileName },
  );
  if (error) {
    console.error(`Could not sign a link for ${fileKey}:`, error.message);
    throw new ApiError(503, "This file isn’t available right now. Try again later.");
  }
  return data.signedUrl;
}
