import cors from "cors";
import express from "express";
import passport from "passport";
import { configurePassport } from "./auth/passport.js";
import { toPublicUser } from "./auth/publicUser.js";
import { getConfig } from "./config.js";
import { csrfOrigin } from "./middleware/csrf.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { UserModel } from "./models/User.js";
import auth from "./routes/auth.js";
import tasks from "./routes/tasks.js";
import { sessionMiddleware } from "./session.js";

export function createApp(): express.Express {
  const { clientOrigin } = getConfig();
  configurePassport();
  const app = express();

  // Vercel and the Vite proxy terminate TLS in front of this process.
  app.set("trust proxy", 1);
  app.use(cors({ origin: clientOrigin }));
  app.use(express.json());
  app.use(sessionMiddleware());
  app.use(passport.initialize());
  app.use(passport.session());
  app.use(csrfOrigin);
  app.use("/api/auth", auth);
  app.use("/api/tasks", tasks);
  if (process.env.VITEST === "true") {
    app.post("/api/test/session", (req, res, next) => {
      const userId =
        typeof req.body === "object" &&
        req.body !== null &&
        "userId" in req.body &&
        typeof req.body.userId === "string"
          ? req.body.userId
          : "";
      void UserModel.findById(userId)
        .then((user) => {
          if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
          }
          req.login(toPublicUser(user), (err) => {
            if (err) {
              next(err);
              return;
            }
            res.status(204).end();
          });
        })
        .catch(next);
    });
  }
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);

  return app;
}
