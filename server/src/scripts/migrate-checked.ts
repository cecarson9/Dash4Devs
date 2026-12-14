import mongoose from "mongoose";
import { getConfig } from "../config.js";
import { renameCheckedToCompleted } from "../models/Task.js";

try {
  const config = getConfig();
  await mongoose.connect(config.mongodbUri, { dbName: config.dbName });
  const modified = await renameCheckedToCompleted();
  console.log(
    `Renamed checked -> completed on ${modified} task(s) in database "${config.dbName}".`,
  );
  await mongoose.disconnect();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
