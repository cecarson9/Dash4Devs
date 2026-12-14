import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { deleteTask, listTasks, updateTask } from "../api/tasks";
import type { Priority, Task } from "../types";

const priorityColor: Record<Priority, string> = {
  High: "var(--priority-high)",
  Medium: "var(--priority-medium)",
  Low: "var(--priority-low)",
};

function TaskRow({
  task,
  pending,
  onToggle,
  onDelete,
}: {
  task: Task;
  pending: boolean;
  onToggle: (id: string, completed: boolean) => void;
  onDelete: (id: string) => void;
}) {
  const color = priorityColor[task.priority];

  return (
    <div className={task.completed ? "row done" : "row"}>
      <div className="bar" style={{ background: color }} />
      <input
        type="checkbox"
        className="task-check"
        checked={task.completed}
        disabled={pending}
        aria-label={task.completed ? `Mark ${task.name} incomplete` : `Mark ${task.name} complete`}
        onChange={(event) => {
          onToggle(task._id, event.target.checked);
        }}
      />
      <div className="task-copy">
        <div
          className={task.completed ? "name done" : "name"}
          style={{ textDecorationLine: task.completed ? "line-through" : "none" }}
        >
          {task.name}
        </div>
        {task.description ? <div className="desc">{task.description}</div> : null}
      </div>
      <div className="row-actions">
        <Link className="btn ghost" to={`/edit/${task._id}`}>
          Edit
        </Link>
        <button type="button" className="btn ghost" onClick={() => onDelete(task._id)}>
          Delete
        </button>
      </div>
      <span className="pill" style={{ color, borderColor: color }}>
        {task.priority.toLowerCase()}
      </span>
    </div>
  );
}

export default function TaskList() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      const next = await listTasks();
      setTasks(next);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load tasks");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  async function onToggle(id: string, completed: boolean) {
    setPendingId(id);
    try {
      await updateTask(id, { completed });
      await loadTasks();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not update task");
    } finally {
      setPendingId(null);
    }
  }

  async function onDelete(id: string) {
    setPendingId(id);
    try {
      await deleteTask(id);
      await loadTasks();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not delete task");
    } finally {
      setPendingId(null);
    }
  }

  const openCount = tasks.filter((task) => !task.completed).length;

  return (
    <section className="card">
      <div className="hd">
        <span className="lbl">To-do · {openCount} open</span>
        <span className="handle" aria-hidden="true">
          ⋮⋮
        </span>
      </div>
      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <p className="empty">Loading tasks…</p> : null}
      {!loading && tasks.length === 0 ? <p className="empty">No tasks yet.</p> : null}
      {tasks.map((task) => (
        <TaskRow
          key={task._id}
          task={task}
          pending={pendingId === task._id}
          onToggle={(id, completed) => {
            void onToggle(id, completed);
          }}
          onDelete={(id) => {
            void onDelete(id);
          }}
        />
      ))}
    </section>
  );
}
