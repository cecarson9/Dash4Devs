import { Outlet } from "react-router-dom";
import { useAuth } from "./auth/auth-context";
import Navbar from "./components/Navbar";

export default function App() {
  const { error } = useAuth();
  return (
    <div className="app-shell">
      <Navbar />
      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}
      <Outlet />
    </div>
  );
}
