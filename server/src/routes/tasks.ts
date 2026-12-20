import { Router, type Request } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { TaskModel, type Priority, type Task } from "../models/Task.js";

const router = Router();

router.use(requireAuth);

const ALLOWED_FIELDS = ["name", "priority", "description", "completed"] as const;
type TaskField = (typeof ALLOWED_FIELDS)[number];
type TaskUpdate = Partial<Pick<Task, TaskField>>;

const priorityRank: Record<Priority, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickUpdates(body: unknown): TaskUpdate {
  if (!isRecord(body)) return {};
  const updates: TaskUpdate = {};
  for (const key of ALLOWED_FIELDS) {
    if (!(key in body)) continue;
    if (key === "name") updates.name = body.name as Task["name"];
    if (key === "priority") updates.priority = body.priority as Task["priority"];
    if (key === "description") updates.description = body.description as Task["description"];
    if (key === "completed") updates.completed = body.completed as Task["completed"];
  }
  return updates;
}

function createdAtTime(task: Task): number {
  return task.createdAt ? new Date(task.createdAt).getTime() : 0;
}

function compareTasks(a: Task, b: Task): number {
  const completedDiff = Number(a.completed) - Number(b.completed);
  if (completedDiff !== 0) return completedDiff;
  const rankDiff = (priorityRank[a.priority] ?? 99) - (priorityRank[b.priority] ?? 99);
  if (rankDiff !== 0) return rankDiff;
  return createdAtTime(a) - createdAtTime(b);
}

function currentOwnerId(req: Request): string {
  if (!req.user) {
    throw new Error("Not signed in");
  }
  return req.user.id;
}

router.get("/", async (req, res) => {
  const tasks = await TaskModel.find({ ownerId: currentOwnerId(req) });
  tasks.sort(compareTasks);
  res.status(200).json(tasks);
});

router.get("/:id", async (req, res) => {
  const task = await TaskModel.findOne({ _id: req.params.id, ownerId: currentOwnerId(req) });
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.status(200).json(task);
});

router.post("/", async (req, res) => {
  // ownerId in the body is ignored. The session user owns the new task.
  const task = await TaskModel.create({
    ...pickUpdates(req.body),
    ownerId: currentOwnerId(req),
  });
  res.status(201).json(task);
});

router.patch("/:id", async (req, res) => {
  const task = await TaskModel.findOneAndUpdate(
    { _id: req.params.id, ownerId: currentOwnerId(req) },
    pickUpdates(req.body),
    {
      // Mongoose 9's name for `new: true`: return the updated document.
      returnDocument: "after",
      runValidators: true,
    },
  );
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.status(200).json(task);
});

router.delete("/:id", async (req, res) => {
  const task = await TaskModel.findOneAndDelete({
    _id: req.params.id,
    ownerId: currentOwnerId(req),
  });
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.status(204).send();
});

export default router;
