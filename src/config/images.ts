import { randomUUID } from "node:crypto";
import { ApiError } from "../utils/ApiError.js";
import { env } from "./env.js";
import { storage } from "./supabase.js";

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
export type ImageType = keyof typeof TYPES;

/** The public bucket. Anyone can see what is in it. */
const bucket = storage?.from(env.IMAGE_BUCKET);

/** Puts an image in the owner's public folder and returns its address. */
export async function hostImage(ownerId: string, image: Buffer, type: ImageType) {
  if (!bucket) {
    console.error("Image uploads need the SUPABASE_ keys in .env");
    throw new ApiError(503, "Image uploads aren’t available yet. Try again later.");
  }
  const path = `${ownerId}/${randomUUID()}.${type}`;
  const { error } = await bucket.upload(path, image, {
    contentType: TYPES[type],
    // Names are never reused, so browsers can keep images for a year.
    cacheControl: "31536000",
  });
  if (error) {
    console.error("Image upload failed:", error.message);
    throw new ApiError(502, "We couldn’t upload this image. Please try again.");
  }
  return bucket.getPublicUrl(path).data.publicUrl;
}

/** True only for addresses that hostImage returns. */
export function isHostedImage(url: string) {
  const path = url.split("/").slice(-2).join("/");
  return (
    /^[a-f\d]{24}\/[a-f\d-]{36}\.(jpg|png|webp)$/.test(path) &&
    url === bucket?.getPublicUrl(path).data.publicUrl
  );
}
