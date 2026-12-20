import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../auth/auth-context";
import { applyTheme, getPreferredTheme, storeTheme, THEME_STORAGE_KEY, type Theme } from "../theme";

export default function Navbar() {
  const [theme, setTheme] = useState<Theme>(() => getPreferredTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "dark" || stored === "light") return;
      setTheme(media.matches ? "dark" : "light");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    storeTheme(next);
    setTheme(next);
  }

  const nextLabel = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
  const { user, logout } = useAuth();

  return (
    <nav className="nav">
      <NavLink to="/" className="logo">
        Dash4Devs
        <span>~/dashboard</span>
      </NavLink>
      <div className="nav-actions">
        {user ? <span>{user.displayName}</span> : null}
        {user ? (
          <NavLink to="/settings/connections" className="btn ghost">
            connections
          </NavLink>
        ) : null}
        {user ? (
          <button type="button" className="btn ghost" onClick={() => void logout()}>
            logout
          </button>
        ) : null}
        <button type="button" className="btn ghost" onClick={toggleTheme} aria-label={nextLabel}>
          {theme === "dark" ? "light" : "dark"}
        </button>
        {user ? (
          <NavLink to="/create" className="btn">
            + task
          </NavLink>
        ) : null}
      </div>
    </nav>
  );
}
