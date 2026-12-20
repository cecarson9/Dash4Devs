import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { unlinkConnection, type AuthIdentity } from "../api/auth";
import { ApiError } from "../api/tasks";
import { useAuth } from "../auth/auth-context";
import { authErrorMessage } from "../auth/messages";

const PROVIDERS = ["github", "google"] as const;

export default function Connections() {
  const { user, providers, refresh } = useAuth();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const queryError = authErrorMessage(params.get("error"));
  const identities = user?.identities ?? [];
  const lastIdentity = identities.length <= 1;

  async function unlink(provider: string) {
    setBusy(provider);
    setActionError(null);
    try {
      await unlinkConnection(provider);
      await refresh();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign("/login");
        return;
      }
      setActionError(err instanceof Error ? err.message : "Could not unlink that account");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card">
      <div className="hd">
        <span className="lbl" role="heading" aria-level={1}>
          Connected accounts
        </span>
        <span className="handle" aria-hidden="true">
          ⋮⋮
        </span>
      </div>
      {queryError ? (
        <p className="banner" role="alert">
          {queryError}
        </p>
      ) : null}
      {actionError ? (
        <p className="banner" role="alert">
          {actionError}
        </p>
      ) : null}
      {PROVIDERS.map((provider) => {
        const identity = identities.find((item) => item.provider === provider);
        const label = provider === "github" ? "GitHub" : "Google";
        const available = providers[provider];
        return (
          <div className="row" key={provider}>
            <div className="task-copy">
              <div className="name">{label}</div>
              <div className="desc">{identity ? describe(identity) : "Not linked"}</div>
              {identity && lastIdentity ? (
                <p className="empty">This is your only sign-in method, so it stays linked.</p>
              ) : null}
              {!identity && !available ? (
                <p className="empty">{label} sign-in is not configured.</p>
              ) : null}
            </div>
            <div className="row-actions">
              {identity ? (
                <button
                  type="button"
                  className="btn ghost"
                  disabled={lastIdentity || busy !== null}
                  onClick={() => {
                    void unlink(provider);
                  }}
                >
                  Unlink
                </button>
              ) : available ? (
                <form method="post" action={`/api/auth/${provider}/link`}>
                  <button type="submit" className="btn">
                    Link
                  </button>
                </form>
              ) : (
                <button type="button" className="btn" disabled>
                  Link
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function describe(identity: AuthIdentity): string {
  const parts = [identity.username, identity.email].filter(
    (part): part is string => typeof part === "string" && part.length > 0,
  );
  return parts.length > 0 ? parts.join(" · ") : "Linked";
}
