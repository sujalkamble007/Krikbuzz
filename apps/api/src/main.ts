import { config } from "dotenv";
import { resolve } from "node:path";
import { createApplication } from "./app";
import { parseEnvironment } from "./config/environment";

async function bootstrap() {
  config({ path: resolve(__dirname, "../../../.env"), quiet: true });
  const env = parseEnvironment(process.env);
  const app = await createApplication(process.env);
  app.enableShutdownHooks();
  await app.listen(env.port, env.trustLoopbackProxy ? "127.0.0.1" : "0.0.0.0");
}

void bootstrap().catch((error) => {
  // Configuration validation omits values. Avoid dumping arbitrary startup errors.
  const message =
    error instanceof Error && error.message.startsWith("Invalid environment:")
      ? error.message
      : "API startup failed";
  console.error(JSON.stringify({ level: "error", message }));
  process.exitCode = 1;
});
