import mongoose, { Schema, model, type UpdateQuery } from "mongoose";

export const PRIORITIES = ["High", "Medium", "Low"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Persisted task. The client keeps its own copy of this type. */
export interface Task {
  name: string;
  priority: Priority;
  description: string;
  completed: boolean;
  completedAt: Date | null;
  /** Set for tasks created by a signed-in user. Older documents stay unowned. */
  ownerId?: mongoose.Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

const taskSchema = new Schema<Task>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    priority: { type: String, required: true, enum: PRIORITIES },
    description: { type: String, default: "", maxlength: 2000 },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true,
      required: false,
      // Queries filter on it. Responses keep the previous task shape.
      select: false,
    },
  },
  { timestamps: true },
);

taskSchema.set("toJSON", {
  transform(_doc, ret: { ownerId?: unknown }) {
    delete ret.ownerId;
    return ret;
  },
});

taskSchema.pre("save", function () {
  if (!this.isModified("completed") && !(this.isNew && this.completed)) return;
  this.completedAt = this.completed ? new Date() : null;
});

taskSchema.pre("findOneAndUpdate", async function () {
  const update = this.getUpdate();
  if (!update || Array.isArray(update)) return;

  const completed = readCompleted(update);
  if (typeof completed !== "boolean") return;

  const current = await this.model.findOne(this.getQuery()).select("completed");
  if (current && current.completed === completed) return;

  const next: UpdateQuery<Task> = { ...update };
  const set: Record<string, unknown> = { ...(next.$set ?? {}) };
  if (completed) {
    set.completedAt = new Date();
    next.$set = set;
  } else {
    delete set.completedAt;
    next.$set = set;
    next.$unset = { ...next.$unset, completedAt: 1 };
  }
  this.setUpdate(next);
});

function readCompleted(update: UpdateQuery<Task>): unknown {
  if (update.$set && typeof update.$set === "object" && "completed" in update.$set) {
    return update.$set.completed;
  }
  if ("completed" in update) return update.completed;
  return undefined;
}

export const TaskModel = model<Task>("Task", taskSchema);

export async function renameCheckedToCompleted(): Promise<number> {
  const collection = mongoose.connection.collection("tasks");
  const result = await collection.updateMany({ checked: { $exists: true } }, [
    { $set: { completed: "$checked" } },
    { $unset: "checked" },
  ]);
  return result.modifiedCount;
}
