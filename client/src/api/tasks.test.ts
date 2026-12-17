import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createTask, deleteTask, getTask, listTasks, updateTask } from "./tasks";
import type { Task } from "../types";

const task: Task = {
  _id: "abc",
  name: "Write tests",
  priority: "High",
  description: "Mocked fetch",
  completed: false,
  completedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("tasks api", () => {
  it("lists, reads, creates, updates, and deletes with relative /api URLs", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "DELETE") return new Response(null, { status: 204 });
      if (method === "POST") return jsonResponse({ ...task, name: "Created" }, 201);
      if (method === "PATCH") return jsonResponse({ ...task, completed: true });
      const url = String(input);
      if (url.endsWith("/abc")) return jsonResponse(task);
      return jsonResponse([task]);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(listTasks()).resolves.toEqual([task]);
    await expect(getTask("abc")).resolves.toEqual(task);
    await expect(
      createTask({ name: "Created", priority: "High", description: "" }),
    ).resolves.toMatchObject({ name: "Created" });
    await expect(updateTask("abc", { completed: true })).resolves.toMatchObject({
      completed: true,
    });
    await expect(deleteTask("abc")).resolves.toBeUndefined();

    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls).toEqual([
      "/api/tasks",
      "/api/tasks/abc",
      "/api/tasks",
      "/api/tasks/abc",
      "/api/tasks/abc",
    ]);
    for (const url of urls) {
      expect(url.startsWith("/api/tasks")).toBe(true);
      expect(url.includes("://")).toBe(false);
    }

    const post = fetchMock.mock.calls[2]?.[1];
    expect(post).toMatchObject({
      method: "POST",
      body: JSON.stringify({ name: "Created", priority: "High", description: "" }),
    });
    const patch = fetchMock.mock.calls[3]?.[1];
    expect(patch).toMatchObject({
      method: "PATCH",
      body: JSON.stringify({ completed: true }),
    });
    expect(fetchMock.mock.calls[4]?.[1]).toMatchObject({ method: "DELETE" });
  });

  it("throws the server error message and field details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          { error: "Validation failed", details: { name: "Path `name` is required." } },
          400,
        ),
      ),
    );

    const error = await createTask({ name: "", priority: "Low" }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: "Validation failed",
      status: 400,
      details: { name: "Path `name` is required." },
    });
  });

  it("falls back to the status text when the error body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 500, statusText: "Server Error" })),
    );

    await expect(getTask("missing")).rejects.toThrow("Server Error");
  });

  it("sends the browser to /login when a task request is unauthorized", async () => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Not signed in" }, 401)),
    );

    await expect(listTasks()).rejects.toThrow("Not signed in");
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("propagates a not-found message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Task not found" }, 404)),
    );

    await expect(deleteTask("missing")).rejects.toThrow("Task not found");
    await expect(listTasks()).rejects.toThrow("Task not found");
    await expect(updateTask("missing", { completed: true })).rejects.toThrow("Task not found");
  });
});
