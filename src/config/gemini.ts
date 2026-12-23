import { GoogleGenAI } from "@google/genai";
import { env } from "./env.js";

/** Null without a key. The AI finder then matches words instead. */
export const gemini = env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
  : null;

/** Tried in this order. The first is sometimes too busy to answer. */
export const geminiModels = [env.GEMINI_MODEL, env.GEMINI_BACKUP_MODEL];
