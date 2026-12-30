import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "./app";

describe("app", () => {
  it("returns 404 for an unknown address", async () => {
    const response = await request(app).get("/unknown");
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "not found" });
  });

  it("returns 400 for malformed JSON", async () => {
    const response = await request(app)
      .post("/unknown")
      .set("Content-Type", "application/json")
      .send("{ broken");
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "bad request" });
  });
});
