"use client";

import * as React from "react";
import {
  api,
  type StorageOptionsDto,
  type StoragePlaceDto,
  type StorageSourceDto,
} from "@workspace/api-client";
import { toast } from "sonner";
import {
  useConnectionTest,
  type ConnectionTestTarget,
} from "@/hooks/use-source-connection-test";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

/** "This server": the folder of the all-in-one image. */
export const THIS_SERVER = "this-server";

type Place = Pick<StoragePlaceDto, "sourceId" | "container">;

const PLACE: ConnectionTestTarget<Place> = {
  start: async (testStoragePlaceDto) => {
    const place = await api.storage.storageControllerTest({
      testStoragePlaceDto,
    });
    return { id: place.id, test: place.test! };
  },
  get: async (id) =>
    (await api.storage.storageControllerGet({ id })).test ?? null,
  cancel: (id) => api.storage.storageControllerCancel({ id }),
};

/** For a place whose source the person may not use: it is not in the options. */
const CONTAINER_OF: Partial<
  Record<StoragePlaceDto["sourceType"], StorageSourceDto["containerKind"]>
> = {
  S3_COMPATIBLE_STORAGE: "bucket",
  POSTGRESQL: "database",
  DATABRICKS: "catalog",
};

export type StorageChoice = ReturnType<typeof useStorageChoice>;

/**
 * Where something is kept: a source and what it is divided into, a bucket, a
 * database or a catalog, tested by writing to it. The same for the results of
 * workflows and for uploaded files, which only S3 takes. What counts is a
 * tested place: until then the choice before stays in force.
 */
export function useStorageChoice({
  area,
  value,
  enabled = true,
  onChange,
}: {
  area: "uploads" | "workflows";
  /** In force now. null: this server, or none; undefined: not known yet. */
  value: StoragePlaceDto | null | undefined;
  enabled?: boolean;
  /** A place was tested, or this server chosen (null). A throw undoes it. */
  onChange: (place: StoragePlaceDto | null) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [options, setOptions] = React.useState<StorageOptionsDto | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [picked, setPicked] = React.useState<Partial<Place>>({});
  /** The place tested last, and the files a bucket held then. */
  const [passed, setPassed] = React.useState<{ id: string; files?: number }>();
  const test = useConnectionTest(PLACE);

  const load = React.useCallback(() => {
    api.storage
      .storageControllerOptions()
      .then((next) => {
        setOptions(next);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  React.useEffect(() => {
    if (!enabled) return;
    load();
    // Back from adding a source in the other tab.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [enabled, load]);

  const local = Boolean(
    area === "uploads" ? options?.localUploads : options?.localWorkflows,
  );
  const sources = (options?.sources ?? []).filter(({ keeps }) =>
    keeps.includes(area),
  );
  const fits = sources.filter(({ reason }) => !reason);
  const sourceId =
    picked.sourceId ??
    value?.sourceId ??
    (local ? THIS_SERVER : fits.length === 1 ? fits[0]!.id : "");
  const own = sources.find(({ id }) => id === sourceId);
  const container = (
    picked.container ??
    (value?.sourceId === sourceId ? value.container : own?.container) ??
    ""
  ).trim();

  const here = sourceId === THIS_SERVER;
  const ready = Boolean(options) && value !== undefined;
  const placeId = !ready
    ? undefined
    : here
      ? null
      : value?.sourceId === sourceId && value.container === container
        ? value.id
        : undefined;

  const change = async (place: StoragePlaceDto | null): Promise<boolean> => {
    try {
      await onChange(place);
      return true;
    } catch (error) {
      toast.error(await extractApiErrorMessage(error, t("storage.saveFailed")));
      return false;
    }
  };

  const run = async (): Promise<StoragePlaceDto | undefined> => {
    if (!own || own.reason || !container) return undefined;
    const done = await test.runTest(
      () => Promise.resolve({ sourceId, container }),
      { closeOnSuccess: true },
    );
    if (!done) return undefined;
    const place: StoragePlaceDto = {
      id: done.id,
      sourceId,
      sourceName: own.name,
      sourceType: own.type,
      container,
    };
    if (!(await change(place))) return undefined;
    setPicked({});
    const { files } = (done.test.result ?? {}) as { files?: number };
    setPassed({ id: done.id, files });
    return place;
  };

  return {
    area,
    options,
    failed,
    ready,
    local,
    sources,
    sourceId,
    container: picked.container ?? container,
    containerKind:
      own?.containerKind ??
      (value && value.sourceId === sourceId
        ? CONTAINER_OF[value.sourceType]
        : undefined) ??
      "bucket",
    /** In force, but closed to the person who looks at it. */
    foreign: value && value.sourceId === sourceId && !own ? value : null,
    source: own,
    here,
    /** The tested place; null: this server; undefined: none usable yet. */
    placeId,
    passed: placeId && passed?.id === placeId ? passed : null,
    /** Files can be taken, after a test if need be. */
    possible:
      placeId !== undefined ||
      Boolean(ready && own && !own.reason && container),
    test,
    setSource: (next: string) => {
      setPicked({ sourceId: next });
      if (next === THIS_SERVER && value) void change(null);
    },
    setContainer: (next: string) => setPicked({ sourceId, container: next }),
    runTest: () => void run(),
    /** The place to use, tested now if need be; undefined when that failed. */
    ensure: async (): Promise<StoragePlaceDto | null | undefined> =>
      placeId === undefined ? run() : here ? null : value,
  };
}
