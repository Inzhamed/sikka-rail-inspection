import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Admin } from "./environment";

const BACKEND = path.resolve(import.meta.dirname, "../../../backend");
const START_TIMEOUT = 60_000;
const STOP_TIMEOUT = 15_000;

/** The backend's own virtual environment when there is one, as on a developer's machine. */
function python(): string {
  if (process.env.E2E_PYTHON) return process.env.E2E_PYTHON;
  const candidates = [".venv/Scripts/python.exe", ".venv/bin/python"].map((file) => path.join(BACKEND, file));
  return candidates.find(existsSync) ?? "python";
}

/** Only what a program needs to run: settings of a developer's shell must not change the tests. */
const INHERITED = ["PATH", "Path", "SYSTEMROOT", "SystemRoot", "TEMP", "TMP", "HOME", "LD_LIBRARY_PATH"];

interface Options {
  port: number;
  siteOrigin: string;
  admin: Admin;
}

/** Starts the API with an empty database of its own. Returns a function that stops it and drops the database. */
export async function startApi({ port, siteOrigin, admin }: Options): Promise<() => Promise<void>> {
  const inherited = Object.fromEntries(INHERITED.map((name) => [name, process.env[name]]));
  const server = spawn(python(), [path.join(import.meta.dirname, "api.py"), String(port)], {
    cwd: BACKEND,
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...inherited,
      PYTHONPATH: BACKEND,
      PYTHONUTF8: "1",
      PYTHONDONTWRITEBYTECODE: "1",
      MONGO_URI: process.env.E2E_MONGO_URI || "mongodb://127.0.0.1:27017",
      MONGO_DB: `sikka_test_e2e_${Math.floor(Date.now() / 1000)}_${randomBytes(4).toString("hex")}`,
      JWT_SECRET: randomBytes(48).toString("base64url"),
      CORS_ORIGINS: siteOrigin,
      ADMIN_EMAIL: admin.email,
      ADMIN_PASSWORD: admin.password,
      SEED_SAMPLE_DATA: "true",
    },
  });

  let output = "";
  for (const stream of [server.stdout, server.stderr]) {
    stream.on("data", (chunk) => (output = (output + chunk).slice(-8_000)));
  }
  const exited = new Promise<void>((resolve) => server.once("close", () => resolve()));
  server.once("error", (error) => (output += error.message));

  const stop = async () => {
    server.stdin.end();
    const late = setTimeout(() => server.kill(), STOP_TIMEOUT);
    await exited;
    clearTimeout(late);
    if (server.exitCode !== 0) throw new Error(`The API did not stop cleanly, its database may remain:\n${output}`);
  };

  const deadline = Date.now() + START_TIMEOUT;
  while (Date.now() < deadline && server.exitCode === null && server.pid !== undefined) {
    const answer = await fetch(`http://127.0.0.1:${port}/api/ready`).catch(() => null);
    if (answer?.ok) return stop;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (server.pid !== undefined && server.exitCode === null) await stop().catch(() => undefined);
  throw new Error(`The API did not start. Is MongoDB running, and are the backend packages installed?\n${output}`);
}
