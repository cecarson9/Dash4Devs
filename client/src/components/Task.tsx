import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ApiError, createTask, getTask, updateTask } from "../api/tasks";
import { isPriority, type Priority } from "../types";

interface TaskFormValues {
  name: string;
  priority: Priority | "";
  description: string;
}

const emptyForm: TaskFormValues = {
  name: "",
  priority: "",
  description: "",
};

export default function Task() {
  const [form, setForm] = useState<TaskFormValues>(emptyForm);
  const [isNew, setIsNew] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, string>>({});
  const params = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    const id = params.id;
    if (!id) return;

    let cancelled = false;
    setIsNew(false);
    setLoading(true);

    getTask(id)
      .then((task) => {
        if (cancelled) return;
        setForm({
          name: task.name,
          priority: task.priority,
          description: task.description,
        });
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          navigate("/");
          return;
        }
        setError(err instanceof Error ? err.message : "Could not load task");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [params.id, navigate]);

  function updateForm(value: Partial<TaskFormValues>) {
    setForm((prev) => ({ ...prev, ...value }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isPriority(form.priority)) {
      setDetails({ priority: "Priority is required" });
      return;
    }

    setSaving(true);
    setError(null);
    setDetails({});

    const payload = {
      name: form.name,
      priority: form.priority,
      description: form.description,
    };

    try {
      if (isNew) {
        await createTask(payload);
      } else if (params.id) {
        await updateTask(params.id, payload);
      }
      navigate("/");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.message);
        setDetails(err.details ?? {});
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not save task");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <div className="hd">
        <span className="lbl">{isNew ? "New task" : "Edit task"}</span>
        <span className="handle" aria-hidden="true">
          ⋮⋮
        </span>
      </div>
      <div className="form-body">
        {loading ? <p className="empty">Loading task…</p> : null}
        {error ? (
          <p className="banner" role="alert">
            {error}
          </p>
        ) : null}
        <div className="field">
          <label htmlFor="name">Name</label>
          <input
            id="name"
            name="name"
            type="text"
            required
            maxLength={200}
            placeholder="Enter task here"
            value={form.name}
            onChange={(event) => updateForm({ name: event.target.value })}
          />
          {details.name ? (
            <p className="field-error" role="alert">
              {details.name}
            </p>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor="description">Description</label>
          <input
            id="description"
            name="description"
            type="text"
            maxLength={2000}
            placeholder="Enter description here"
            value={form.description}
            onChange={(event) => updateForm({ description: event.target.value })}
          />
          {details.description ? (
            <p className="field-error" role="alert">
              {details.description}
            </p>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor="priority">Priority</label>
          <select
            id="priority"
            name="priority"
            required
            value={form.priority}
            onChange={(event) => {
              const value = event.target.value;
              updateForm({ priority: isPriority(value) ? value : "" });
            }}
          >
            <option value="" disabled>
              Select priority
            </option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          {details.priority ? (
            <p className="field-error" role="alert">
              {details.priority}
            </p>
          ) : null}
        </div>
        <div>
          <button type="submit" className="btn" disabled={saving || loading}>
            {saving ? "Saving" : "Save task"}
          </button>
        </div>
      </div>
    </form>
  );
}
