const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;
const configuredApi = configuredApiUrl ? new URL(configuredApiUrl) : null;
const isLoopbackApi = configuredApi !== null &&
  ["localhost", "127.0.0.1", "[::1]"].includes(configuredApi.hostname);
const apiBaseUrl = configuredApi && !isLoopbackApi ? configuredApi.origin : "";

type ApiEnvelope<T> = { data: T };
type ApiErrorPayload = { error?: { code?: string; message?: string } };

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function fetchWithRefresh(path: string, init: RequestInit, allowRefresh: boolean): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers,
    credentials: "include"
  });

  const refreshable = !["/api/auth/login", "/api/auth/refresh"].includes(path);
  if (response.status === 401 && allowRefresh && refreshable) {
    const refreshed = await fetch(`${apiBaseUrl}/api/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" }
    });
    if (refreshed.ok) {
      return fetchWithRefresh(path, init, false);
    }
  }

  return response;
}

async function request<T>(path: string, init: RequestInit, allowRefresh: boolean): Promise<T> {
  const response = await fetchWithRefresh(path, init, allowRefresh);
  if (!response.ok) {
    const payload = await response.json() as ApiErrorPayload;
    throw new ApiError(
      payload.error?.message ?? "The request could not be completed.",
      response.status,
      payload.error?.code
    );
  }

  const payload = await response.json() as ApiEnvelope<T>;
  return payload.data;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, { method: "GET" }, true);
}

export function apiPost<T, Body = unknown>(path: string, body: Body): Promise<T> {
  return request<T>(path, { method: "POST", body: JSON.stringify(body) }, true);
}

export function apiPut<T, Body = unknown>(path: string, body: Body): Promise<T> {
  return request<T>(path, { method: "PUT", body: JSON.stringify(body) }, true);
}

export function apiPatch<T, Body = unknown>(path: string, body: Body): Promise<T> {
  return request<T>(path, { method: "PATCH", body: JSON.stringify(body) }, true);
}

export async function apiDownload(path: string): Promise<void> {
  const response = await fetchWithRefresh(path, { method: "GET" }, true);
  if (!response.ok) {
    const payload = await response.json() as ApiErrorPayload;
    throw new ApiError(
      payload.error?.message ?? "The download could not be completed.",
      response.status,
      payload.error?.code
    );
  }

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const fileName = match?.[1] ?? "report";
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
