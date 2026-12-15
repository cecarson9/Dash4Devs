import { createApp } from "./app.js";
import { getConfig, type AppConfig } from "./config.js";
import { connectDb } from "./db.js";

function readConfig(): AppConfig {
  try {
    return getConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const config = readConfig();
const app = createApp();

await connectDb();
console.log(`Connected to MongoDB database "${config.dbName}"`);

app.listen(config.port, () => {
  console.log(`Server listening on port ${config.port}`);
});
