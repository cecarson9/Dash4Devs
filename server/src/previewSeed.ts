import type { Priority } from "./models/Task.js";

export interface PreviewTaskSeed {
  name: string;
  priority: Priority;
  description: string;
  completed: boolean;
}

export const PREVIEW_TASKS: PreviewTaskSeed[] = [
  {
    name: "Allow Atlas connections from anywhere",
    priority: "High",
    description: "Vercel Functions do not share one outbound IP. Network Access needs 0.0.0.0/0.",
    completed: true,
  },
  {
    name: "Use dash4devs_preview for pull request deploys",
    priority: "High",
    description: "Production stays on dash4devs. Preview deployments must not write those tasks.",
    completed: true,
  },
  {
    name: "Confirm the task list loads from /api/tasks",
    priority: "High",
    description: "The Vite app calls that relative path on the same domain as the static files.",
    completed: false,
  },
  {
    name: "Write the sort test before changing the comparator",
    priority: "Medium",
    description: "Open tasks first, then High, Medium, Low, then the oldest createdAt.",
    completed: false,
  },
  {
    name: "Sketch the projects tab",
    priority: "Medium",
    description: "A project needs a name, tags, notes, and the tasks that belong to it.",
    completed: false,
  },
  {
    name: "Read the Express on Vercel guide",
    priority: "Medium",
    description: "One Node function serves the API. The client build is static output.",
    completed: true,
  },
  {
    name: "Try today's LeetCode challenge",
    priority: "Low",
    description: "Time-box it to half an hour and write down the approach that failed.",
    completed: false,
  },
  {
    name: "Note one GitHub contribution from this week",
    priority: "Low",
    description: "Something to link when the GitHub tab exists.",
    completed: false,
  },
];

/**
 * Seed is allowed only for a database name ending in `_preview`, or for a
 * URI whose every host is localhost or 127.0.0.1. Anything else throws
 * before a connection is opened.
 */
export function assertPreviewSeedAllowed(mongodbUri: string, mongodbDb: string | undefined): void {
  const dbName = mongodbDb?.trim() ?? "";
  if (dbName.endsWith("_preview") || mongodbUriHostsAreLocal(mongodbUri)) return;
  throw new Error(
    'Refusing to seed. Set MONGODB_DB to a name ending in "_preview" (preview deploys use dash4devs_preview), or point MONGODB_URI at localhost or 127.0.0.1.',
  );
}

export function mongodbUriHostsAreLocal(mongodbUri: string): boolean {
  const withoutQuery = mongodbUri.split("?")[0] ?? "";
  const schemeSep = withoutQuery.indexOf("://");
  if (schemeSep === -1) return false;

  let authority = withoutQuery.slice(schemeSep + 3);
  const at = authority.lastIndexOf("@");
  if (at !== -1) authority = authority.slice(at + 1);
  const slash = authority.indexOf("/");
  if (slash !== -1) authority = authority.slice(0, slash);
  if (!authority) return false;

  const hosts = authority.split(",").filter((part) => part.length > 0);
  if (hosts.length === 0) return false;

  return hosts.every((hostPort) => {
    let host = hostPort;
    if (host.startsWith("[")) {
      const end = host.indexOf("]");
      host = end === -1 ? host : host.slice(1, end);
    } else {
      host = host.replace(/:\d+$/, "");
    }
    host = host.toLowerCase();
    return host === "localhost" || host === "127.0.0.1";
  });
}
