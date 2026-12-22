/**
 * Loads the files that are fetched on demand. One can fail because the connection is gone, or because a new version
 * was published and the old files no longer exist. Reloading the page fixes the second and makes the first worse: it
 * ends on the browser's own error page. So ask the site first, and reload only when it answers.
 */
import { perTab } from "@/lib/storage";

const RELOADED_AT = "sikka.reloaded-at";
const MIN_INTERVAL = 60_000;
const ANSWER_WITHIN = 5_000;

/** Thrown when a file did not load and reloading was no answer. The error boundary offers to try again. */
export class ChunkError extends Error {}

interface Environment {
  siteAnswers: () => Promise<boolean>;
  reload: () => void;
}

/** Whether index.html can be fetched right now, past every cache. */
export const siteAnswers = (): Promise<boolean> =>
  fetch(import.meta.env.BASE_URL, {
    method: "HEAD",
    cache: "no-store",
    signal: AbortSignal.timeout(ANSWER_WITHIN),
  }).then(
    (response) => response.ok,
    () => false,
  );

const BROWSER: Environment = { siteAnswers, reload: () => window.location.reload() };

const typedIn = new Set<HTMLInputElement | HTMLTextAreaElement>();

/** Remembers the fields people type in, so that isTyping() can tell. */
export function watchTyping(): void {
  document.addEventListener("input", ({ target }) => {
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) typedIn.add(target);
  });
}

function isTyping(): boolean {
  for (const field of typedIn) if (!field.isConnected) typedIn.delete(field);
  return [...typedIn].some(({ value }) => value !== "");
}

async function load<T>(fetchFile: () => Promise<T>, env: Environment, mayReload: () => boolean): Promise<T> {
  try {
    return await fetchFile();
  } catch (cause) {
    const last = Number(perTab.get(RELOADED_AT) ?? 0);
    // Reloaded a moment ago and still missing: another reload would be the start of a loop.
    if (Date.now() - last < MIN_INTERVAL || !(await env.siteAnswers()) || !mayReload()) {
      throw new ChunkError("A file of the site did not load", { cause });
    }
    perTab.set(RELOADED_AT, String(Date.now()));
    env.reload();
    // The page is about to go away. Showing an error until then would only flash.
    return new Promise<never>(() => undefined);
  }
}

/** For the file of a page. It is opened after leaving the previous one, so nothing typed there is at stake. */
export const loadPage = <T>(fetchFile: () => Promise<T>, env = BROWSER): Promise<T> => load(fetchFile, env, () => true);

/** For a part of a page that is already open. Never reloads over something that is being typed. */
export const loadPart = <T>(fetchFile: () => Promise<T>, env = BROWSER): Promise<T> =>
  load(fetchFile, env, () => !isTyping());
