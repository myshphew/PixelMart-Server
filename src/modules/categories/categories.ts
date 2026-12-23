import type { ObjectId } from "mongodb";

export type CategoryDocument = {
  _id: ObjectId;
  name: string;
  slug: string;
  isActive: boolean;
};

/** What `npm run seed-categories` puts in the database. */
export const CATEGORIES = [
  { name: "UI kits", slug: "ui-kits" },
  { name: "Templates", slug: "templates" },
  { name: "Fonts", slug: "fonts" },
  { name: "Icons", slug: "icons" },
  { name: "3D", slug: "3d" },
  { name: "Audio", slug: "audio" },
] as const;
