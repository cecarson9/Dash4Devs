import mongoose from "mongoose";
import { getConfig } from "../config.js";
import { connectDb } from "../db.js";
import { TaskModel } from "../models/Task.js";
import { assertPreviewSeedAllowed, PREVIEW_TASKS } from "../previewSeed.js";

try {
  const config = getConfig();
  assertPreviewSeedAllowed(config.mongodbUri, process.env.MONGODB_DB);
  await connectDb();
  const created = await TaskModel.create(PREVIEW_TASKS);
  console.log(`Inserted ${created.length} preview task(s) into database "${config.dbName}".`);
  await mongoose.disconnect();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
