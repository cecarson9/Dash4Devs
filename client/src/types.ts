/** JSON task returned by the API. The server keeps its own copy of this type. */
export const PRIORITIES = ["High", "Medium", "Low"] as const;

export type Priority = (typeof PRIORITIES)[number];

export interface Task {
  _id: string;
  name: string;
  priority: Priority;
  description: string;
  completed: boolean;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskInput {
  name: string;
  priority: Priority;
  description?: string;
  completed?: boolean;
}

export type TaskUpdate = Partial<TaskInput>;

export function isPriority(value: string): value is Priority {
  return PRIORITIES.some((priority) => priority === value);
}
