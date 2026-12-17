import { describe, expect, it } from "vitest";
import { assertPreviewSeedAllowed, mongodbUriHostsAreLocal, PREVIEW_TASKS } from "./previewSeed.js";

const atlas = "mongodb+srv://user:secret@cluster.example.net/dash4devs?retryWrites=true";

describe("preview seed guard", () => {
  it("allows a database name ending in _preview", () => {
    expect(() => assertPreviewSeedAllowed(atlas, "dash4devs_preview")).not.toThrow();
    expect(() => assertPreviewSeedAllowed(atlas, "  dash4devs_preview  ")).not.toThrow();
  });

  it("allows localhost and 127.0.0.1 even when the database name is production", () => {
    expect(mongodbUriHostsAreLocal("mongodb://localhost:27017/dash4devs")).toBe(true);
    expect(mongodbUriHostsAreLocal("mongodb://user:secret@127.0.0.1:27017/dash4devs")).toBe(true);
    expect(mongodbUriHostsAreLocal("mongodb://localhost:27017,127.0.0.1:27018/dash4devs")).toBe(
      true,
    );
    expect(() =>
      assertPreviewSeedAllowed("mongodb://localhost:27017/dash4devs", undefined),
    ).not.toThrow();
    expect(() =>
      assertPreviewSeedAllowed("mongodb://127.0.0.1:27017/dash4devs", "dash4devs"),
    ).not.toThrow();
  });

  it("refuses a remote database that is not a preview database", () => {
    expect(mongodbUriHostsAreLocal(atlas)).toBe(false);
    expect(
      mongodbUriHostsAreLocal("mongodb://localhost:27017,db.example.net:27017/dash4devs"),
    ).toBe(false);
    expect(() => assertPreviewSeedAllowed(atlas, undefined)).toThrow(/Refusing to seed/);
    expect(() => assertPreviewSeedAllowed(atlas, "dash4devs")).toThrow(/Refusing to seed/);
    expect(() => assertPreviewSeedAllowed(atlas, "preview")).toThrow(/Refusing to seed/);
    expect(() => assertPreviewSeedAllowed(atlas, "dash4devs_preview_backup")).toThrow(
      /Refusing to seed/,
    );
  });
});

describe("preview seed tasks", () => {
  it("inserts a short mixed list with some tasks already completed", () => {
    expect(PREVIEW_TASKS).toHaveLength(8);
    expect(new Set(PREVIEW_TASKS.map((task) => task.priority))).toEqual(
      new Set(["High", "Medium", "Low"]),
    );
    expect(PREVIEW_TASKS.some((task) => task.completed)).toBe(true);
    expect(PREVIEW_TASKS.some((task) => !task.completed)).toBe(true);
    for (const task of PREVIEW_TASKS) {
      expect(task.name.trim().length).toBeGreaterThan(0);
      expect(task.description.trim().length).toBeGreaterThan(0);
    }
  });
});
