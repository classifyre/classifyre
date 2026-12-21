/**
 * The embedded chat remembers, per person and per workspace, how it was left:
 * open or closed, docked in its page or floating where it was dragged, and,
 * for each saved subject (a Data Product), which conversation was in front.
 * A reload or the next visit opens it the same way. It lives in a cookie of
 * this browser only; the server never reads it. The conversations themselves
 * are kept by the server (`assistant-chats.ts`): only their ids are here.
 */

export type AssistantDock = "docked" | "floating";

export interface FloatingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AssistantUiState {
  open: boolean;
  dock: AssistantDock;
  rect: FloatingRect | null;
  /** Subject → the id of the conversation in front, most recent last. */
  threads: Record<string, string>;
}

export const EMPTY_ASSISTANT_UI: AssistantUiState = {
  open: false,
  dock: "docked",
  rect: null,
  threads: {},
};

/** Keeps the cookie well below the 4 KB a browser allows. */
export const MAX_REMEMBERED_THREADS = 12;
const MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
const VERSION = 1;

/** One cookie per person and workspace; ids are reduced to cookie-safe text. */
export function assistantUiCookieName(
  userId: string,
  workspace: string,
): string {
  const safe = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, "_");
  return `classifyre-assistant.${safe(workspace)}.${safe(userId)}`;
}

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function encodeAssistantUi(state: AssistantUiState): string {
  const entries = Object.entries(state.threads).slice(-MAX_REMEMBERED_THREADS);
  return encodeURIComponent(
    JSON.stringify({
      v: VERSION,
      o: state.open ? 1 : 0,
      d: state.dock === "floating" ? "f" : "d",
      r: state.rect
        ? [state.rect.x, state.rect.y, state.rect.width, state.rect.height].map(
            Math.round,
          )
        : undefined,
      t: Object.fromEntries(entries),
    }),
  );
}

export function decodeAssistantUi(raw: string | undefined): AssistantUiState {
  if (!raw) return EMPTY_ASSISTANT_UI;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as {
      v?: unknown;
      o?: unknown;
      d?: unknown;
      r?: unknown;
      t?: unknown;
    };
    if (parsed.v !== VERSION) return EMPTY_ASSISTANT_UI;
    const r = Array.isArray(parsed.r) ? parsed.r : null;
    const rect =
      r && r.length === 4 && r.every(finite)
        ? { x: r[0]!, y: r[1]!, width: r[2]!, height: r[3]! }
        : null;
    const threads =
      parsed.t && typeof parsed.t === "object" && !Array.isArray(parsed.t)
        ? Object.fromEntries(
            Object.entries(parsed.t as Record<string, unknown>).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === "string" && entry[1].length > 0,
            ),
          )
        : {};
    return {
      open: parsed.o === 1,
      dock: parsed.d === "f" ? "floating" : "docked",
      rect,
      threads,
    };
  } catch {
    return EMPTY_ASSISTANT_UI;
  }
}

export function readAssistantUi(name: string): AssistantUiState {
  if (typeof document === "undefined") return EMPTY_ASSISTANT_UI;
  const row = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${name}=`));
  return decodeAssistantUi(row?.slice(name.length + 1));
}

export function writeAssistantUi(name: string, state: AssistantUiState): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeAssistantUi(state)}; path=/; max-age=${MAX_AGE_SECONDS}; SameSite=Lax`;
}

/** The conversation in front for `subject`, moved to the most recent end. */
export function rememberThread(
  threads: Record<string, string>,
  subject: string,
  threadId: string,
): Record<string, string> {
  const rest = Object.entries(threads).filter(([key]) => key !== subject);
  return Object.fromEntries(
    [...rest, [subject, threadId]].slice(-MAX_REMEMBERED_THREADS),
  );
}
