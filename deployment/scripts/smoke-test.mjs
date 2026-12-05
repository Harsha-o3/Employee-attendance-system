function parseOrigin(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid HTTP or HTTPS origin.`);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`${name} must be an origin without credentials, path, query, or fragment.`);
  }
  return url.origin;
}

const apiUrl = parseOrigin(process.env.API_URL ?? "http://localhost:4000", "API_URL");
const webUrl = parseOrigin(process.env.WEB_URL ?? "http://localhost:3000", "WEB_URL");

async function checkJson(url, expectedStatus, label) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${label} returned HTTP ${response.status}.`);
  const body = await response.json();
  if (body.status !== expectedStatus) throw new Error(`${label} returned an unexpected health status.`);
}

async function main() {
  await checkJson(`${apiUrl}/api/health`, "ok", "API liveness check");
  await checkJson(`${apiUrl}/api/health/ready`, "ready", "Database readiness check");
  const webResponse = await fetch(`${webUrl}/login`, { signal: AbortSignal.timeout(8000) });
  if (!webResponse.ok) throw new Error(`Frontend login route returned HTTP ${webResponse.status}.`);
  console.log("Deployment smoke checks passed: API liveness, database readiness, and frontend login route.");
}

main().catch((error) => {
  console.error(`Deployment smoke checks failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
});
