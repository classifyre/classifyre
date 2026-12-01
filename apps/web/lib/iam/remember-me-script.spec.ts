import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const SCRIPT_PATH = path.resolve(
  __dirname,
  "../../../../helm/classifyre/files/iam/theme/login/resources/js/remember-me.js",
);

const STORAGE_KEY = "classifyre:iam:rememberMeUnchecked";

interface FakeCheckbox {
  tagName: string;
  type: string;
  checked: boolean;
  listeners: Record<string, Array<() => void>>;
  addEventListener(event: string, fn: () => void): void;
  trigger(event: string): void;
}

function makeCheckbox(checked = false): FakeCheckbox {
  const listeners: Record<string, Array<() => void>> = {};
  return {
    tagName: "INPUT",
    type: "checkbox",
    checked,
    listeners,
    addEventListener(event, fn) {
      (listeners[event] ??= []).push(fn);
    },
    trigger(event) {
      for (const fn of listeners[event] ?? []) fn();
    },
  };
}

function makeStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

function runScript(options: {
  checkbox?: FakeCheckbox | null;
  hasError?: boolean;
  readyState?: "loading" | "interactive" | "complete";
  sessionStorage?: ReturnType<typeof makeStorage> | {
    getItem(): never;
    setItem(): never;
    removeItem(): never;
  };
}) {
  const source = fs.readFileSync(SCRIPT_PATH, "utf8");
  const docListeners: Record<string, Array<() => void>> = {};
  const document = {
    readyState: options.readyState ?? "complete",
    getElementById: (id: string) =>
      id === "rememberMe" ? (options.checkbox ?? null) : null,
    querySelector: (selector: string) =>
      options.hasError && selector.includes("alert") ? {} : null,
    addEventListener: (event: string, fn: () => void) => {
      (docListeners[event] ??= []).push(fn);
    },
  };
  const sessionStorage = options.sessionStorage ?? makeStorage();
  vm.runInNewContext(source, { document, sessionStorage, window: { sessionStorage } });
  return {
    fireDomReady: () => {
      for (const fn of docListeners["DOMContentLoaded"] ?? []) fn();
    },
    sessionStorage,
  };
}

describe("Keycloak login theme remember-me.js", () => {
  it("checks #rememberMe on a fresh page with no validation error", () => {
    const checkbox = makeCheckbox(false);
    runScript({ checkbox });
    expect(checkbox.checked).toBe(true);
  });

  it("waits for DOMContentLoaded when document is still loading", () => {
    const checkbox = makeCheckbox(false);
    const { fireDomReady } = runScript({ checkbox, readyState: "loading" });
    expect(checkbox.checked).toBe(false);
    fireDomReady();
    expect(checkbox.checked).toBe(true);
  });

  it("leaves #rememberMe unchecked when a validation error alert is shown", () => {
    const checkbox = makeCheckbox(false);
    runScript({ checkbox, hasError: true });
    expect(checkbox.checked).toBe(false);
  });

  it("remembers when the user explicitly unchecks #rememberMe and clears it when re-checked", () => {
    const storage = makeStorage();
    const checkbox1 = makeCheckbox(false);
    runScript({ checkbox: checkbox1, sessionStorage: storage });
    expect(checkbox1.checked).toBe(true);

    checkbox1.checked = false;
    checkbox1.trigger("change");
    expect(storage.getItem(STORAGE_KEY)).toBe("1");

    // Subsequent render in the same tab keeps it unchecked.
    const checkbox2 = makeCheckbox(false);
    runScript({ checkbox: checkbox2, sessionStorage: storage });
    expect(checkbox2.checked).toBe(false);

    // Re-checking clears the opt-out marker.
    checkbox2.checked = true;
    checkbox2.trigger("change");
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("exits cleanly when #rememberMe is absent (e.g. Remember Me disabled in Keycloak UI)", () => {
    expect(() => runScript({ checkbox: null })).not.toThrow();
  });

  it("still checks #rememberMe on a fresh page when sessionStorage throws SecurityError", () => {
    const checkbox = makeCheckbox(false);
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(() =>
      runScript({ checkbox, sessionStorage: throwingStorage }),
    ).not.toThrow();
    expect(checkbox.checked).toBe(true);
  });
});
