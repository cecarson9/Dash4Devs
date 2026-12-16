import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import type { Express } from "express";
import { getConfig, resolveDbName } from "../config.js";
import { TaskModel, renameCheckedToCompleted } from "../models/Task.js";
import { createApp } from "../app.js";

let mongod: MongoMemoryServer;
let app: Express;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  delete process.env.MONGODB_DB;
  process.env.CLIENT_ORIGIN = "http://localhost:5173";
  delete process.env.PORT;

  mongoose.set("bufferCommands", false);
  const config = getConfig();
  await mongoose.connect(config.mongodbUri, { dbName: config.dbName });
  app = createApp();
});

afterEach(async () => {
  await mongoose.connection.collection("tasks").deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

async function createTask(body: Record<string, unknown>) {
  const response = await request(app).post("/api/tasks").send(body);
  expect(response.status).toBe(201);
  return response.body as {
    _id: string;
    name: string;
    priority: string;
    description: string;
    completed: boolean;
    completedAt: string | null;
  };
}

describe("config", () => {
  it("requires MONGODB_URI", () => {
    const previous = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    try {
      expect(() => getConfig()).toThrow(/MONGODB_URI is required/);
    } finally {
      process.env.MONGODB_URI = previous;
    }
  });

  it("defaults PORT to 5050 and CLIENT_ORIGIN to the Vite dev server", () => {
    const previousPort = process.env.PORT;
    const previousOrigin = process.env.CLIENT_ORIGIN;
    delete process.env.PORT;
    delete process.env.CLIENT_ORIGIN;
    try {
      const config = getConfig();
      expect(config.port).toBe(5050);
      expect(config.clientOrigin).toBe("http://localhost:5173");
    } finally {
      if (previousPort === undefined) delete process.env.PORT;
      else process.env.PORT = previousPort;
      if (previousOrigin === undefined) delete process.env.CLIENT_ORIGIN;
      else process.env.CLIENT_ORIGIN = previousOrigin;
    }
  });

  it("rejects a non-integer PORT", () => {
    const previous = process.env.PORT;
    process.env.PORT = "5050.5";
    try {
      expect(() => getConfig()).toThrow(/PORT must be an integer/);
    } finally {
      if (previous === undefined) delete process.env.PORT;
      else process.env.PORT = previous;
    }
  });

  it("reads the database name from MONGODB_DB, the URI, or dash4devs", () => {
    const previous = process.env.MONGODB_DB;
    delete process.env.MONGODB_DB;
    try {
      expect(resolveDbName("mongodb://localhost:27017/dash4devs")).toBe("dash4devs");
      expect(resolveDbName("mongodb://localhost:27017")).toBe("dash4devs");
      expect(resolveDbName("mongodb://h1,h2/custom")).toBe("custom");
      expect(
        resolveDbName("mongodb+srv://user:pass@cluster.example.net/dash4devs?retryWrites=true"),
      ).toBe("dash4devs");
      process.env.MONGODB_DB = "tasks";
      expect(resolveDbName("mongodb://localhost:27017/dash4devs")).toBe("tasks");
    } finally {
      if (previous === undefined) delete process.env.MONGODB_DB;
      else process.env.MONGODB_DB = previous;
    }
  });
});

describe("task routes", () => {
  it("returns an empty list", async () => {
    const response = await request(app).get("/api/tasks");
    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("allows only the configured client origin", async () => {
    const allowed = await request(app).get("/api/tasks").set("Origin", "http://localhost:5173");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");

    const blocked = await request(app).get("/api/tasks").set("Origin", "http://evil.example");
    expect(blocked.headers["access-control-allow-origin"]).not.toBe("http://evil.example");
  });

  it("creates a task and applies defaults", async () => {
    const response = await request(app).post("/api/tasks").send({
      name: "  Write routes  ",
      priority: "High",
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      name: "Write routes",
      priority: "High",
      description: "",
      completed: false,
      completedAt: null,
    });
    expect(response.body._id).toEqual(expect.any(String));
    expect(response.body.createdAt).toEqual(expect.any(String));
    expect(response.body.updatedAt).toEqual(expect.any(String));
    expect(response.body.checked).toBeUndefined();
  });

  it("ignores the legacy checked field on create", async () => {
    const task = await createTask({
      name: "Legacy field",
      priority: "Medium",
      checked: true,
    });
    expect(task.completed).toBe(false);
    expect(task).not.toHaveProperty("checked");
  });

  it("returns 400 when name is missing, blank, or too long", async () => {
    const missing = await request(app).post("/api/tasks").send({ priority: "Low" });
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe("Validation failed");
    expect(missing.body.details.name).toEqual(expect.any(String));

    const blank = await request(app).post("/api/tasks").send({ name: "   ", priority: "Low" });
    expect(blank.status).toBe(400);
    expect(blank.body.details.name).toEqual(expect.any(String));

    const tooLong = await request(app)
      .post("/api/tasks")
      .send({ name: "n".repeat(201), priority: "Low" });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.details.name).toEqual(expect.any(String));
  });

  it("returns 400 for a bad priority or an oversized description", async () => {
    const priority = await request(app).post("/api/tasks").send({
      name: "Bad priority",
      priority: "Urgent",
    });
    expect(priority.status).toBe(400);
    expect(priority.body.error).toBe("Validation failed");
    expect(priority.body.details.priority).toEqual(expect.any(String));

    const description = await request(app)
      .post("/api/tasks")
      .send({ name: "Long", priority: "Low", description: "d".repeat(2001) });
    expect(description.status).toBe(400);
    expect(description.body.details.description).toEqual(expect.any(String));
  });

  it("gets a task by id and returns 404 or 400 otherwise", async () => {
    const created = await createTask({ name: "Find me", priority: "Low", description: "here" });

    const found = await request(app).get(`/api/tasks/${created._id}`);
    expect(found.status).toBe(200);
    expect(found.body.name).toBe("Find me");

    const missing = await request(app).get(
      `/api/tasks/${new mongoose.Types.ObjectId().toString()}`,
    );
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "Task not found" });

    const invalid = await request(app).get("/api/tasks/not-an-id");
    expect(invalid.status).toBe(400);
    expect(invalid.body).toEqual({ error: "Invalid id" });
  });

  it("patches only the fields that were sent", async () => {
    const created = await createTask({
      name: "Keep me",
      priority: "High",
      description: "original",
    });

    const response = await request(app).patch(`/api/tasks/${created._id}`).send({
      priority: "Low",
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: "Keep me",
      priority: "Low",
      description: "original",
      completed: false,
    });
  });

  it("returns the existing task when a patch body is empty", async () => {
    const created = await createTask({
      name: "Untouched",
      priority: "Medium",
      description: "same",
    });
    const response = await request(app).patch(`/api/tasks/${created._id}`).send({});
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: "Untouched",
      priority: "Medium",
      description: "same",
    });
  });

  it("does not let a patch set completedAt or the legacy checked field", async () => {
    const created = await request(app).post("/api/tasks").send({
      name: "Done",
      priority: "High",
      completed: true,
    });
    expect(created.status).toBe(201);
    const completedAt = created.body.completedAt as string;
    expect(Date.parse(completedAt)).not.toBeNaN();

    await new Promise((resolve) => setTimeout(resolve, 15));

    const response = await request(app).patch(`/api/tasks/${created.body._id}`).send({
      description: "updated",
      completedAt: null,
      checked: false,
    });

    expect(response.status).toBe(200);
    expect(response.body.description).toBe("updated");
    expect(response.body.completed).toBe(true);
    expect(response.body.completedAt).toBe(completedAt);
    expect(response.body).not.toHaveProperty("checked");
  });

  it("sets completedAt when a task is completed and clears it when reopened", async () => {
    const created = await createTask({ name: "Toggle", priority: "Medium" });
    expect(created.completedAt).toBeNull();

    const done = await request(app).patch(`/api/tasks/${created._id}`).send({ completed: true });
    expect(done.status).toBe(200);
    expect(done.body.completed).toBe(true);
    expect(Date.parse(done.body.completedAt)).not.toBeNaN();

    const reopened = await request(app)
      .patch(`/api/tasks/${created._id}`)
      .send({ completed: false });
    expect(reopened.status).toBe(200);
    expect(reopened.body.completed).toBe(false);
    expect(reopened.body.completedAt).toBeNull();
  });

  it("sets completedAt when a task is created already completed", async () => {
    const response = await request(app).post("/api/tasks").send({
      name: "Start done",
      priority: "Low",
      completed: true,
    });
    expect(response.status).toBe(201);
    expect(response.body.completed).toBe(true);
    expect(Date.parse(response.body.completedAt)).not.toBeNaN();
  });

  it("returns 404 and 400 for patch and delete misses", async () => {
    const missingId = new mongoose.Types.ObjectId().toString();

    const patchMissing = await request(app).patch(`/api/tasks/${missingId}`).send({ name: "Nope" });
    expect(patchMissing.status).toBe(404);
    expect(patchMissing.body).toEqual({ error: "Task not found" });

    const patchInvalid = await request(app).patch("/api/tasks/not-an-id").send({ name: "Nope" });
    expect(patchInvalid.status).toBe(400);
    expect(patchInvalid.body).toEqual({ error: "Invalid id" });

    const created = await createTask({ name: "Validate patch", priority: "High" });
    const badPriority = await request(app)
      .patch(`/api/tasks/${created._id}`)
      .send({ priority: "Urgent" });
    expect(badPriority.status).toBe(400);
    expect(badPriority.body.details.priority).toEqual(expect.any(String));

    const deleteMissing = await request(app).delete(`/api/tasks/${missingId}`);
    expect(deleteMissing.status).toBe(404);
    expect(deleteMissing.body).toEqual({ error: "Task not found" });

    const deleteInvalid = await request(app).delete("/api/tasks/not-an-id");
    expect(deleteInvalid.status).toBe(400);
    expect(deleteInvalid.body).toEqual({ error: "Invalid id" });
  });

  it("deletes a task with 204 and no body", async () => {
    const created = await createTask({ name: "Remove", priority: "Low" });
    const response = await request(app).delete(`/api/tasks/${created._id}`);
    expect(response.status).toBe(204);
    expect(response.text).toBe("");

    const missing = await request(app).get(`/api/tasks/${created._id}`);
    expect(missing.status).toBe(404);
  });

  it("sorts by completed, then priority, then createdAt", async () => {
    await TaskModel.create([
      {
        name: "low-open",
        priority: "Low",
        completed: false,
        createdAt: new Date("2026-01-04T00:00:00.000Z"),
      },
      {
        name: "high-open-later",
        priority: "High",
        completed: false,
        createdAt: new Date("2026-01-03T00:00:00.000Z"),
      },
      {
        name: "high-open-earlier",
        priority: "High",
        completed: false,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
      },
      {
        name: "medium-open",
        priority: "Medium",
        completed: false,
        createdAt: new Date("2026-01-02T00:00:00.000Z"),
      },
      {
        name: "high-done",
        priority: "High",
        completed: true,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ]);

    const response = await request(app).get("/api/tasks");
    expect(response.status).toBe(200);
    expect(response.body.map((task: { name: string }) => task.name)).toEqual([
      "high-open-earlier",
      "high-open-later",
      "medium-open",
      "low-open",
      "high-done",
    ]);
  });

  it("returns a generic 500 and logs unexpected errors", async () => {
    const findSpy = vi
      .spyOn(TaskModel, "find")
      .mockRejectedValueOnce(new Error("database exploded"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await request(app).get("/api/tasks");
      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Internal server error" });
      expect(JSON.stringify(response.body)).not.toContain("database exploded");
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      findSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});

describe("checked migration", () => {
  it("renames checked to completed and leaves other documents alone", async () => {
    await mongoose.connection.collection("tasks").insertMany([
      { name: "was-checked", priority: "High", checked: true },
      { name: "was-open", priority: "Low", checked: false },
      { name: "already", priority: "Medium", completed: true },
    ]);

    const modified = await renameCheckedToCompleted();
    expect(modified).toBe(2);

    const docs = await mongoose.connection.collection("tasks").find({}).sort({ name: 1 }).toArray();
    const byName = new Map(docs.map((doc) => [doc.name, doc]));

    expect(byName.get("was-checked")).toMatchObject({ completed: true });
    expect(byName.get("was-checked")).not.toHaveProperty("checked");
    expect(byName.get("was-open")).toMatchObject({ completed: false });
    expect(byName.get("was-open")).not.toHaveProperty("checked");
    expect(byName.get("already")).toMatchObject({ completed: true });
    expect(byName.get("already")).not.toHaveProperty("checked");
  });
});
