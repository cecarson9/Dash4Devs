import type { Task, TaskInput, TaskUpdate } from "../types";

export class ApiError extends Error {
  readonly status: number;
  readonly details?: Record<string, string>;

  constructor(message: string, status: number, details?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === "string");
}

async function readError(response: Response): Promise<ApiError> {
  let message = response.statusText || `Request failed with status ${response.status}`;
  let details: Record<string, string> | undefined;

  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === "string" && body.error.trim() !== "") {
      message = body.error;
    }
    if (isRecord(body) && isStringRecord(body.details)) {
      details = body.details;
    }
  } catch {
    // Keep the status text when the body is not JSON.
  }

  return new ApiError(message, response.status, details);
}

function redirectToLogin(status: number): void {
  if (status !== 401 || typeof window === "undefined") return;
  window.location.assign("/login");
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, { ...init, credentials: "same-origin" });
  if (!response.ok) {
    redirectToLogin(response.status);
    throw await readError(response);
  }
  return response;
}

async function readJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await request(path, init);
  return (await response.json()) as T;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export function listTasks(): Promise<Task[]> {
  return readJson<Task[]>("/api/tasks");
}

export function getTask(id: string): Promise<Task> {
  return readJson<Task>(`/api/tasks/${encodeURIComponent(id)}`);
}

export function createTask(input: TaskInput): Promise<Task> {
  return readJson<Task>("/api/tasks", jsonInit("POST", input));
}

export function updateTask(id: string, input: TaskUpdate): Promise<Task> {
  return readJson<Task>(`/api/tasks/${encodeURIComponent(id)}`, jsonInit("PATCH", input));
}

export async function deleteTask(id: string): Promise<void> {
  await request(`/api/tasks/${encodeURIComponent(id)}`, { method: "DELETE" });
}
