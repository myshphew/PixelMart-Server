/** The files sellers sell. They go straight from the browser to storage. */
import { randomUUID } from "node:crypto";
import type { ObjectId } from "mongodb";
import { createUploadUrl, getFileSize } from "../../config/storage.js";
import { ApiError } from "../../utils/ApiError.js";

export const FILE_TYPES = [
  "zip",
  "pdf",
  "psd",
  "ai",
  "fig",
  "ttf",
  "otf",
  "mp3",
  "mp4",
] as const;

export const MAX_FILE_BYTES = 50_000_000;

/** What createUpload hands out: a random name and one of the file types. */
export const UPLOAD_ID = new RegExp(`^[a-f\\d-]{36}\\.(${FILE_TYPES.join("|")})$`);

/** The seller's ID comes from their login, so nobody can name another's file. */
const toFileKey = (sellerId: ObjectId, uploadId: string) =>
  `products/${sellerId.toHexString()}/${uploadId}`;

export async function createUpload(sellerId: ObjectId, fileType: string) {
  const uploadId = `${randomUUID()}.${fileType}`;
  const uploadUrl = await createUploadUrl(toFileKey(sellerId, uploadId));
  return { uploadId, uploadUrl };
}

/** The uploaded file's real details, read from storage and not from the form. */
export async function readUpload(sellerId: ObjectId, uploadId: string) {
  const fileKey = toFileKey(sellerId, uploadId);
  const fileSize = await getFileSize(fileKey);
  if (!fileSize) throw invalidFile("Upload the file again.");
  if (fileSize > MAX_FILE_BYTES) throw invalidFile("Use a file up to 50 MB.");
  return { fileKey, fileSize, fileType: uploadId.split(".")[1] ?? "" };
}

const invalidFile = (message: string) =>
  new ApiError(400, "Check the details and try again", {
    fields: { uploadId: message },
  });
