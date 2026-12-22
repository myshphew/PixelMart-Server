import { ApiError } from "../utils/ApiError.js";
import { env } from "./env.js";
import { storage } from "./supabase.js";

const DOWNLOAD_SECONDS = 60;

/** The private bucket with the sellers' files, or null without keys. */
const bucket =
  storage && env.STORAGE_BUCKET ? storage.from(env.STORAGE_BUCKET) : null;

/** An address the browser can send one new file to. Works for two hours. */
export async function createUploadUrl(fileKey: string) {
  if (!bucket) {
    console.error("Uploads need the SUPABASE_ and STORAGE_ keys in .env");
    throw new ApiError(503, "File uploads aren’t available yet. Try again later.");
  }
  const { data, error } = await bucket.createSignedUploadUrl(fileKey);
  if (error) {
    console.error("Could not create an upload address:", error.message);
    throw new ApiError(502, "We couldn’t start the upload. Please try again.");
  }
  return data.signedUrl;
}

/** Bytes, or null when there is no such file. */
export async function getFileSize(fileKey: string) {
  const info = await bucket?.info(fileKey);
  return info?.data?.size ?? null;
}

/** Only frees up space, so a failure is logged and not shown. */
export async function deleteFile(fileKey: string) {
  const result = await bucket?.remove([fileKey]);
  if (result?.error) {
    console.error(`Could not delete ${fileKey}:`, result.error.message);
  }
}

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
