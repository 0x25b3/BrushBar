/**
 * The few BUSY Bar HTTP API calls this app makes, straight over `fetch`.
 *
 * busy-lib's client covers the whole API; loading it took about a fifth of the app's 128 KiB heap. These calls are
 * all the app needs, and all of them are on the list of endpoints a JS app may use:
 *
 *   POST   /api/display/draw      draw elements
 *   DELETE /api/display/draw      clear elements
 *   POST   /api/audio/play        play a sound from the app's package
 *   DELETE /api/audio/play        stop it
 *   GET    /api/apps/settings     the app's own settings
 *   GET    /api/time              the bar's local time, for its UTC offset
 */

const BASE = `http://${__BUSY_ADDR__}/api`;

/** An HTTP error from the bar, with its status. */
export class ApiError extends Error {
  readonly status: number;
  constructor(method: string, path: string, status: number) {
    super(`${method} ${path}: HTTP ${status}`);
    this.status = status;
  }
}

async function call(method: string, path: string, body?: unknown): Promise<Response> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  const response = await fetch(BASE + path, init);
  if (!response.ok) throw new ApiError(method, path, response.status);
  return response;
}

export async function displayDraw(app: string, elements: readonly object[]): Promise<void> {
  await call("POST", "/display/draw", { application_name: app, priority: 50, elements });
}

/** Clears the given elements, or all of the app's elements when `ids` is omitted. */
export async function displayClear(app: string, ids?: readonly string[]): Promise<void> {
  await call("DELETE", "/display/draw", ids ? { application_name: app, element_ids: ids } : { application_name: app });
}

export async function audioPlay(app: string, path: string): Promise<void> {
  await call("POST", "/audio/play", { application_name: app, path });
}

/** Stops the sound. Resolves quietly when nothing is playing (the bar answers 410). */
export async function audioStop(): Promise<void> {
  try {
    await call("DELETE", "/audio/play");
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 410)) throw err;
  }
}

/** The app's stored settings values, or null when none are stored. */
export async function appSettings(appId: string): Promise<Record<string, unknown> | null> {
  const response = await call("GET", `/apps/settings?app_id=${encodeURIComponent(appId)}`);
  const document = (await response.json()) as { values?: unknown };
  const values = document.values;
  return typeof values === "object" && values !== null && !Array.isArray(values) ? (values as Record<string, unknown>) : null;
}

/** The bar's local time as ISO 8601 with its offset, e.g. "2026-11-30T20:18:08+01:00". */
export async function deviceTime(): Promise<string> {
  const response = await call("GET", "/time");
  const body = (await response.json()) as { timestamp?: unknown };
  if (typeof body.timestamp !== "string") throw new Error("GET /time: no timestamp");
  return body.timestamp;
}
