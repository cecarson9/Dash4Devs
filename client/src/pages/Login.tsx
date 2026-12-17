import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/auth-context";
import { authErrorMessage } from "../auth/messages";

export default function Login() {
  const { user, loading, providers, error } = useAuth();
  const [params] = useSearchParams();
  const message = authErrorMessage(params.get("error"));

  if (loading) return <p className="empty">Loading…</p>;
  if (user) return <Navigate to="/" replace />;

  return (
    <section className="card">
      <div className="hd">
        <span className="lbl" role="heading" aria-level={1}>
          Sign in
        </span>
        <span className="handle" aria-hidden="true">
          ⋮⋮
        </span>
      </div>
      <div className="form-body">
        {message ? (
          <p className="banner" role="alert">
            {message}
          </p>
        ) : null}
        {error ? (
          <p className="banner" role="alert">
            {error}
          </p>
        ) : null}
        <ProviderButton
          name="GitHub"
          href="/api/auth/github"
          enabled={providers.github}
        />
        <ProviderButton
          name="Google"
          href="/api/auth/google"
          enabled={providers.google}
        />
      </div>
    </section>
  );
}

function ProviderButton({
  name,
  href,
  enabled,
}: {
  name: string;
  href: string;
  enabled: boolean;
}) {
  if (!enabled) {
    return (
      <div>
        <button type="button" className="btn" disabled>
          Continue with {name}
        </button>
        <p className="empty">{name} sign-in is not configured.</p>
      </div>
    );
  }
  return (
    <a className="btn" href={href}>
      Continue with {name}
    </a>
  );
}
