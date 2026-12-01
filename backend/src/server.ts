import "dotenv/config";
import { buildApp } from "./app.js";

const app = buildApp();

try {
  await app.listen({ host: "127.0.0.1", port: Number(process.env.PORT ?? 3000) });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
