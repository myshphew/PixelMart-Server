import type { RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import { hostImage, type ImageType } from "../../config/images.js";
import { getUser } from "../../middlewares/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { parse } from "../../utils/validation.js";
import { createUpload, FILE_TYPES, MAX_FILE_BYTES } from "./product-file.js";

const MAX_IMAGE_BYTES = 4_000_000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
}).single("image");

/** Reads the image from the request into memory. */
export const receiveImage: RequestHandler = (req, res, next) => {
  upload(req, res, (error: unknown) => {
    if (!(error instanceof multer.MulterError)) return next(error);
    next(
      error.code === "LIMIT_FILE_SIZE"
        ? new ApiError(413, "Use an image up to 4 MB.")
        : new ApiError(400, "Send one image."),
    );
  });
};

/** Looks at the first bytes, as a file's name and type can be made up. */
function getImageType(file: Buffer): ImageType | null {
  const text = file.toString("latin1", 0, 12);
  if (text.startsWith("\xff\xd8\xff")) return "jpg";
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (text.startsWith("RIFF") && text.endsWith("WEBP")) return "webp";
  return null;
}

/** POST /api/uploads/image (seller) */
export const postImage: RequestHandler = async (req, res) => {
  const image = req.file?.buffer;
  const type = image && getImageType(image);
  if (!type) throw new ApiError(400, "Use a JPG, PNG or WebP image.");
  const url = await hostImage(getUser(req)._id.toHexString(), image, type);
  res.status(201).json({ url });
};

const productFileBody = z.object({
  fileType: z.enum(FILE_TYPES, "This type of file isn’t supported."),
  fileSize: z
    .number()
    .int()
    .min(1, "This file is empty.")
    .max(MAX_FILE_BYTES, "Use a file up to 50 MB."),
});

/** POST /api/uploads/product-file (seller): where the browser can send a file */
export const postProductFile: RequestHandler = async (req, res) => {
  const { fileType } = parse(productFileBody, req.body);
  res.status(201).json(await createUpload(getUser(req)._id, fileType));
};
