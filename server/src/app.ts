import cors from "cors";
import express from "express";
import passport from "passport";
import { configurePassport } from "./auth/passport.js";
import { getConfig } from "./config.js";
import { csrfOrigin } from "./middleware/csrf.js";
import { errorHandler } from "./middleware/errorHandler.js";
import auth from "./routes/auth.js";
import tasks from "./routes/tasks.js";
import { sessionMiddleware } from "./session.js";

export function createApp(): express.Express {
  const { clientOrigin } = getConfig();
  configurePassport();
  const app = express();

  // Vercel and the Vite proxy terminate TLS in front of this process.
  app.set("trust proxy", 1);
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json());
  app.use(sessionMiddleware());
  app.use(passport.initialize());
  app.use(passport.session());
  app.use(csrfOrigin);
  app.use("/api/auth", auth);
  app.use("/api/tasks", tasks);
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);

  return app;
}
