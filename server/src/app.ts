import cors from "cors";
import express from "express";
import { getConfig } from "./config.js";
import { errorHandler } from "./middleware/errorHandler.js";
import tasks from "./routes/tasks.js";

export function createApp(): express.Express {
  const { clientOrigin } = getConfig();
  const app = express();

  app.use(cors({ origin: clientOrigin }));
  app.use(express.json());
  app.use("/api/tasks", tasks);
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);

  return app;
}
