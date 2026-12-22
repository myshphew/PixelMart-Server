import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      CLIENT_URL: "http://client.test",
      // Never connected to: the tests replace the database.
      MONGODB_URI: "mongodb://unused.test",
    },
  },
});
