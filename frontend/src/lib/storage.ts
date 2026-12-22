/**
 * localStorage and sessionStorage that never throw. A browser can refuse both (private mode, blocked cookies) or run
 * out of room. What it does not take is remembered until the page closes, so the app works the same meanwhile.
 */
export interface SafeStorage {
  get: (key: string) => string | null;
  set: (key: string, value: string) => void;
  remove: (key: string) => void;
}

function safe(name: "localStorage" | "sessionStorage"): SafeStorage {
  /** Only what the browser refused. It wins, because the browser may still hold an older value. */
  const memory = new Map<string, string>();
  const attempt = <T>(action: (storage: Storage) => T): T | undefined => {
    try {
      return action(window[name]);
    } catch {
      return undefined;
    }
  };
  return {
    get: (key) => memory.get(key) ?? attempt((storage) => storage.getItem(key)) ?? null,
    set: (key, value) => {
      memory.set(key, value);
      attempt((storage) => {
        storage.setItem(key, value);
        memory.delete(key);
      });
    },
    remove: (key) => {
      memory.delete(key);
      attempt((storage) => storage.removeItem(key));
    },
  };
}

/** Shared by all tabs, kept between visits. */
export const local = safe("localStorage");
/** For this tab, until it closes. */
export const perTab = safe("sessionStorage");
