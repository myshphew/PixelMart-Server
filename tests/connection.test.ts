import request from "supertest";
import { expect, it, vi } from "vitest";

const connect = vi.hoisted(() => vi.fn());
vi.mock("../src/config/db.js", () => ({
  mongoClient: { connect },
  categories: { find: () => ({ sort: () => ({ toArray: async () => [] }) }) },
}));

const { app } = await import("../src/app.js");

it("connects again after a failed connection", async () => {
  vi.spyOn(console, "error").mockImplementationOnce(() => {});
  connect.mockRejectedValueOnce(new Error("no connection"));

  const failed = await request(app).get("/api/categories");
  expect(failed.status).toBe(500);
  expect(failed.body).toEqual({ message: "Something went wrong" });

  const retried = await request(app).get("/api/categories");
  expect(retried.status).toBe(200);
});
