import { Router } from "express";
import { TaskModel, type Priority, type Task } from "../models/Task.js";

const router = Router();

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

router.get("/", async (_req, res) => {
  const tasks = await TaskModel.find();
  tasks.sort(compareTasks);
  res.status(200).json(tasks);
});

router.get("/:id", async (req, res) => {
  const task = await TaskModel.findById(req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.status(200).json(task);
});

router.post("/", async (req, res) => {
  const task = await TaskModel.create(pickUpdates(req.body));
  res.status(201).json(task);
});

router.patch("/:id", async (req, res) => {
  const task = await TaskModel.findByIdAndUpdate(req.params.id, pickUpdates(req.body), {
    // Mongoose 9's name for `new: true`: return the updated document.
    returnDocument: "after",
    runValidators: true,
  });
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.status(200).json(task);
});

router.delete("/:id", async (req, res) => {
  const task = await TaskModel.findByIdAndDelete(req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.status(204).send();
});

export default router;
