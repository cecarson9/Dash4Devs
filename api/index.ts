import type { IncomingMessage, ServerResponse } from "node:http";
import type { Express } from "express";
import { createApp } from "../server/src/app.js";
import { connectDb } from "../server/src/db.js";
import { urlForExpress } from "../server/src/requestUrl.js";

let app: Express | undefined;

function application(): Express {
  app ??= createApp();
  return app;
}

/**
 * Single Node.js function for the API. `vercel.json` rewrites `/api/:path*`
 * here because a root `api/[...path].ts` file only matches one segment on
 * this runtime. `urlForExpress` puts the `/api` prefix back when the
 * rewrite replaces the path the function sees.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    await connectDb();
    req.url = urlForExpress(req.url);
    await listen(application(), req, res);
  } catch (error) {
    console.error(error);
    if (res.headersSent) return;
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
}

function listen(expressApp: Express, req: IncomingMessage, res: ServerResponse): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    res.once("finish", finish);
    res.once("close", finish);
    res.once("error", (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    try {
      expressApp(req, res);
    } catch (error) {
      if (settled) return;
      settled = true;
      reject(error);
    }
  });
}
