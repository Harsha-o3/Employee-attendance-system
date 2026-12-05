import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createGunzip } from "node:zlib";
import { spawn, spawnSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { resolve } from "node:path";

function runDocker(args, options = {}) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    stdio: options.stdio ?? "pipe",
    env: options.env ?? process.env,
    timeout: options.timeout ?? 30000
  });
  if (result.error || result.status !== 0) {
    const detail = result.stderr?.trim().slice(-800);
    throw new Error(`Docker ${args[0]} failed${detail ? `: ${detail}` : "."}`);
  }
  return result.stdout?.trim() ?? "";
}

async function checksumFile(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest("hex");
}

async function waitForMysql(containerName) {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    const result = spawnSync("docker", [
      "exec", containerName, "sh", "-c",
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqladmin ping --host=127.0.0.1 --user=root --silent'
    ], { stdio: "ignore", timeout: 5000 });
    if (!result.error && result.status === 0) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 2000));
  }
  throw new Error("The disposable MySQL instance did not become ready.");
}

async function restoreDump(filePath, containerName) {
  const child = spawn("docker", [
    "exec", "-i", containerName, "sh", "-c",
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --user=root --database=recovery_check'
  ], { stdio: ["pipe", "ignore", "ignore"] });

  const closed = new Promise((resolveClose, rejectClose) => {
    child.once("error", rejectClose);
    child.once("close", (code) => {
      if (code === 0) resolveClose();
      else rejectClose(new Error("The dump could not be restored into the disposable MySQL instance."));
    });
  });

  try {
    await pipeline(createReadStream(filePath), createGunzip(), child.stdin);
    await closed;
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath) throw new Error("Usage: npm run db:restore-check -- <backup.sql.gz>");
  const backupPath = resolve(inputPath);
  if (!backupPath.toLowerCase().endsWith(".sql.gz")) {
    throw new Error("Provide a compressed .sql.gz backup file.");
  }
  const fileInfo = await stat(backupPath);
  if (!fileInfo.isFile() || fileInfo.size === 0) throw new Error("The backup file is empty or unavailable.");

  const checksumPath = `${backupPath}.sha256`;
  const checksumContent = await readFile(checksumPath, "utf8");
  const checksumMatch = /^([a-f0-9]{64})\s+(.+)\s*$/.exec(checksumContent);
  if (!checksumMatch || checksumMatch[2] !== backupPath.split(/[\\/]/).pop()) {
    throw new Error("The backup checksum file is invalid or does not match the backup name.");
  }
  if (await checksumFile(backupPath) !== checksumMatch[1]) {
    throw new Error("The backup checksum does not match; restore check cancelled.");
  }

  const containerName = `attendance-restore-check-${randomUUID().slice(0, 8)}`;
  const dockerEnv = {
    ...process.env,
    MYSQL_ROOT_PASSWORD: randomBytes(32).toString("hex")
  };
  let containerStarted = false;
  try {
    runDocker([
      "run", "--detach", "--rm", "--name", containerName, "--network", "none",
      "--env", "MYSQL_ROOT_PASSWORD", "--env", "MYSQL_DATABASE=recovery_check", "mysql:8.4"
    ], { env: dockerEnv, timeout: 120000 });
    containerStarted = true;
    await waitForMysql(containerName);
    await restoreDump(backupPath, containerName);

    runDocker([
      "exec", containerName, "sh", "-c",
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqlcheck --check --user=root recovery_check'
    ], { timeout: 600000, stdio: "ignore" });
    const tableCount = Number(runDocker([
      "exec", containerName, "sh", "-c",
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --batch --skip-column-names --user=root --database=recovery_check -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()"'
    ]));
    if (!Number.isInteger(tableCount) || tableCount < 1) {
      throw new Error("The restore completed but no database tables were found.");
    }

    console.log(`Restore check passed: checksum verified, dump restored, and ${tableCount} table(s) checked in a disposable MySQL container.`);
  } finally {
    if (containerStarted) {
      spawnSync("docker", ["rm", "--force", containerName], { stdio: "ignore", timeout: 30000 });
    }
  }
}

main().catch((error) => {
  console.error(`Database restore check failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
});
