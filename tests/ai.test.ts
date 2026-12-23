import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { createIndexes } from "../src/config/indexes.js";
import { addProduct, fonts } from "./addProduct.js";
import { categories, dropTestDb, products, testUri } from "./testDb.js";

vi.mock("../src/config/db.js", () => import("./testDb.js"));

const { config, generateContent } = vi.hoisted(() => {
  const generateContent = vi.fn();
  const config: { gemini: object | null; geminiModels: string[] } = {
    gemini: { models: { generateContent } },
    geminiModels: ["main", "backup"],
  };
  return { config, generateContent };
});
vi.mock("../src/config/gemini.js", () => config);

const ask = (need: unknown) =>
  request(app).post("/api/ai/recommend").send({ need });

const answer = (picks: unknown) =>
  generateContent.mockResolvedValue({ text: JSON.stringify({ picks }) });

describe.skipIf(!testUri)("AI finder", () => {
  beforeAll(createIndexes);

  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    generateContent.mockReset();
    await Promise.all([products, categories].map((c) => c.deleteMany({})));
    await categories.insertOne(fonts);
    await addProduct({ name: "Magazine serif", status: "approved" });
    await addProduct({ name: "Rain loops", status: "approved", totalSales: 9, shortDescription: "Audio", description: "Audio" });
    await addProduct({ name: "Hidden magazine" });
  });

  afterAll(dropTestDb);

  it("only returns products from the list, each once", async () => {
    answer([
      { number: 1, reason: "Calm." },
      { number: 1, reason: "Again." },
      { number: 7, reason: "Made up." },
      { number: -1, reason: "Made up." },
    ]);
    const { body } = await ask("something for a magazine");
    expect(body).toMatchObject({
      isAi: true,
      items: [{ product: { name: "Rain loops" }, reason: "Calm." }],
    });
    expect(body.items).toHaveLength(1);
    expect(body.items[0].product).not.toHaveProperty("fileKey");

    // Word matches come first, then best sellers. Never unapproved ones.
    const sent = JSON.parse(generateContent.mock.calls[0]![0].contents);
    expect(sent.products.map((p: { name: string }) => p.name)).toEqual(["Magazine serif", "Rain loops"]);
    expect(JSON.stringify(sent)).not.toContain("secret/key.zip");
  });

  it("matches words when the AI fails, answers nonsense or is off", async () => {
    const matched = { isAi: false, items: [{ product: { name: "Magazine serif" }, reason: null }] };
    generateContent.mockRejectedValue(new Error("down"));
    expect((await ask('a "magazine" -font')).body).toMatchObject(matched);
    generateContent.mockResolvedValue({ text: "Sure! Here you go" });
    expect((await ask("magazine")).body).toMatchObject(matched);

    const { gemini } = config;
    config.gemini = null;
    expect((await ask("magazine")).body).toMatchObject(matched);
    config.gemini = gemini;
  });

  it("asks the backup model when the first one is busy", async () => {
    generateContent
      .mockRejectedValueOnce(new Error("busy"))
      .mockResolvedValueOnce({ text: '{"picks":[{"number":0,"reason":"Fits."}]}' });
    expect((await ask("magazine")).body).toMatchObject({ isAi: true, items: [{ reason: "Fits." }] });
    expect(generateContent.mock.calls.map(([{ model }]) => model)).toEqual(["main", "backup"]);
  });

  it("checks the text, and limits how often it can be used", async () => {
    answer([]);
    expect((await ask("  ")).status).toBe(400);
    expect((await ask("x".repeat(301))).status).toBe(400);
    expect((await ask({ $gt: "" })).status).toBe(400);
    expect((await ask("nothing fits")).body).toEqual({ isAi: true, items: [] });

    const answers = await Promise.all(Array.from({ length: 10 }, () => ask("font")));
    expect(answers.some(({ status }) => status === 429)).toBe(true);
  });
});
