import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { type Agent } from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import type { IncomingMessage, ServerResponse } from "node:http";
import { connectDb } from "./db.js";
import { TaskModel } from "./models/Task.js";
import { urlForExpress } from "./requestUrl.js";
import { signInAs } from "./test/authAgent.js";

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

describe("urlForExpress", () => {
  it("keeps an /api path Express already matches", () => {
    expect(urlForExpress("/api/tasks")).toBe("/api/tasks");
    expect(urlForExpress("/api/tasks?x=1")).toBe("/api/tasks?x=1");
    expect(urlForExpress("/api/tasks/abc")).toBe("/api/tasks/abc");
  });

  it("rebuilds /api when a rewrite invokes the function at /api or /api/index", () => {
    expect(urlForExpress("/api/index?path=tasks")).toBe("/api/tasks");
    expect(urlForExpress("/api?path=tasks/abc")).toBe("/api/tasks/abc");
    expect(urlForExpress("/api/index?path=tasks&x=1")).toBe("/api/tasks?x=1");
    expect(urlForExpress("/api/index?path=tasks&path=abc")).toBe("/api/tasks/abc");
    expect(urlForExpress("/api/")).toBe("/api/");
  });
});

describe("api handler", () => {
  let mongod: MongoMemoryServer;
  let handler: Handler;
  let agent: Agent;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();
    delete process.env.MONGODB_DB;
    process.env.CLIENT_ORIGIN = "http://localhost:5173";
    delete process.env.PORT;

    mongoose.set("bufferCommands", false);
    const imported = await import("../../api/index.js");
    handler = imported.default;
    await connectDb();
    const signedIn = await signInAs(handler);
    agent = signedIn.agent;
  });

  afterEach(async () => {
    await mongoose.connection.collection("tasks").deleteMany({});
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it("serves GET /api/tasks from the database", async () => {
    const created = await agent
      .post("/api/tasks")
      .send({ name: "Ship the preview", priority: "High" });
    expect(created.status).toBe(201);

    const listed = await agent.get("/api/tasks");
    expect(listed.status).toBe(200);
    expect(listed.headers["content-type"]).toMatch(/application\/json/);
    expect(listed.body).toEqual([
      expect.objectContaining({
        _id: created.body._id,
        name: "Ship the preview",
        priority: "High",
        completed: false,
      }),
    ]);

    const one = await agent.get(`/api/tasks/${created.body._id}`);
    expect(one.status).toBe(200);
    expect(one.body.name).toBe("Ship the preview");
  });

  it("returns JSON rather than an HTML page for an unknown /api path", async () => {
    const response = await agent.get("/api/does-not-exist");
    expect(response.status).toBe(404);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body).toEqual({ error: "Not found" });
    expect(response.text).not.toContain("<html");
  });

  it("routes a rewritten /api/index?path= URL through the /api prefix", async () => {
    const created = await agent
      .post("/api/tasks")
      .send({ name: "Nested", priority: "Low", completed: true });
    expect(created.status).toBe(201);

    const listed = await agent.get("/api/index?path=tasks");
    expect(listed.status).toBe(200);
    expect(listed.body.map((task: { name: string }) => task.name)).toEqual(["Nested"]);

    const one = await agent.get(`/api?path=tasks/${created.body._id}`);
    expect(one.status).toBe(200);
    expect(one.body.name).toBe("Nested");
  });

  it("reuses one Mongoose connection across requests", async () => {
    const connectSpy = vi.spyOn(mongoose, "connect");
    try {
      const first = await agent.get("/api/tasks");
      const second = await agent.get("/api/tasks");
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(connectSpy.mock.calls.length).toBeLessThanOrEqual(1);
    } finally {
      connectSpy.mockRestore();
    }
  });

  it("returns JSON 500 for an unknown error", async () => {
    const findSpy = vi
      .spyOn(TaskModel, "find")
      .mockRejectedValueOnce(new Error("database exploded"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await agent.get("/api/tasks");
      expect(response.status).toBe(500);
      expect(response.headers["content-type"]).toMatch(/application\/json/);
      expect(response.body).toEqual({ error: "Internal server error" });
      expect(response.text).not.toContain("<html");
      expect(JSON.stringify(response.body)).not.toContain("database exploded");
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      findSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
