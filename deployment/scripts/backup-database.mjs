import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const backupDirectory = resolve(process.env.BACKUP_DIR ?? join(repositoryRoot, "database", "backups"));
const timestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const baseName = `attendance-${timestamp}.sql.gz`;
const backupPath = join(backupDirectory, baseName);
const checksumPath = `${backupPath}.sha256`;

async function main() {
  await mkdir(backupDirectory, { recursive: true });

  const dump = spawn("docker", [
    "compose", "exec", "-T", "mysql", "sh", "-c",
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump --user=root --single-transaction --routines --triggers --events --no-tablespaces "$MYSQL_DATABASE"'
  ], { cwd: repositoryRoot, stdio: ["ignore", "pipe", "pipe"] });

  let stderr = "";
  dump.stderr.setEncoding("utf8");
  dump.stderr.on("data", (chunk) => { stderr = `${stderr}${chunk}`.slice(-4000); });
  const exitCode = new Promise((resolveExit, rejectExit) => {
    dump.once("error", rejectExit);
    dump.once("close", resolveExit);
  });
  const checksum = createHash("sha256");
  const hashStream = new Transform({
    transform(chunk, _encoding, callback) {
      checksum.update(chunk);
      callback(null, chunk);
    }
  });

  try {
    await pipeline(dump.stdout, createGzip({ level: 9 }), hashStream, createWriteStream(backupPath, { mode: 0o600 }));
    const code = await exitCode;
    if (code !== 0) throw new Error(`mysqldump exited with code ${String(code)}. ${stderr.trim()}`);
    await chmod(backupPath, 0o600);
    const digest = checksum.digest("hex");
    await writeFile(checksumPath, `${digest}  ${baseName}\n`, { encoding: "utf8", mode: 0o600 });
    await chmod(checksumPath, 0o600);
    console.log(`Database backup written: ${backupPath}`);
    console.log(`SHA-256: ${digest}`);
  } catch (error) {
    dump.kill();
    await rm(backupPath, { force: true });
    await rm(checksumPath, { force: true });
    throw error;
  }
}

main().catch((error) => {
  console.error(`Database backup failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
});
