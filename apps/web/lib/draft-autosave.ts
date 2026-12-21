export type DraftSaveState =
  | "saved"
  | "unsaved"
  | "saving"
  /** Someone else saved in the meantime; nothing more is written. */
  | "conflict"
  | "error";

/**
 * Saves a draft a moment after each change, one save at a time: each save
 * names the version it started from, so two at once would refuse each other.
 */
export function createDraftAutosave<Content, Saved extends { version: number }>(
  options: {
    version: number;
    save: (content: Content, baseVersion: number) => Promise<Saved>;
    isConflict: (error: unknown) => Promise<boolean>;
    onState: (state: DraftSaveState, error?: unknown) => void;
    onSaved: (saved: Saved) => void;
    delayMs?: number;
  },
) {
  let version = options.version;
  let pending: { content: Content } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<boolean> | null = null;
  let stopped = false;

  const run = async (): Promise<boolean> => {
    while (pending && !stopped) {
      const next = pending;
      pending = null;
      options.onState("saving");
      try {
        const saved = await options.save(next.content, version);
        version = saved.version;
        options.onSaved(saved);
      } catch (error) {
        if (await options.isConflict(error)) {
          stopped = true;
          options.onState("conflict");
          return false;
        }
        // Keep it: the next change, or asking again, tries once more.
        pending ??= next;
        options.onState("error", error);
        return false;
      }
    }
    if (stopped) return false;
    options.onState("saved");
    return true;
  };

  /** Writes what is waiting now; true when everything is saved. */
  const flush = (): Promise<boolean> => {
    clearTimeout(timer);
    if (running) {
      return running.then((ok) => (ok && pending ? flush() : ok));
    }
    running = run().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    change(content: Content) {
      if (stopped) return;
      pending = { content };
      options.onState("unsaved");
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), options.delayMs ?? 800);
    },
    flush,
  };
}
