"use client";

import * as React from "react";
import {
  api,
  type StorageOptionsDto,
  type StoragePlaceDto,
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

type Bucket = { sourceId: string; bucket: string };

const BUCKET: ConnectionTestTarget<Bucket> = {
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

export type StorageChoice = ReturnType<typeof useStorageChoice>;

/**
 * Where files are kept: an S3 source and a bucket of it, tested by writing to
 * it. The same for results of workflows and for uploaded files. What counts is
 * a tested bucket: until then the choice before stays in force.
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
  /** A bucket was tested, or this server chosen (null). A throw undoes it. */
  onChange: (place: StoragePlaceDto | null) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [options, setOptions] = React.useState<StorageOptionsDto | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [picked, setPicked] = React.useState<Partial<Bucket>>({});
  /** How many files the last test found, by place. */
  const [files, setFiles] = React.useState<{ id: string; count: number }>();
  const test = useConnectionTest(BUCKET);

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
    // Back from adding an S3 source in the other tab.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [enabled, load]);

  const local = Boolean(
    area === "uploads" ? options?.localUploads : options?.localWorkflows,
  );
  const sources = options?.sources ?? [];
  const fits = sources.filter(({ reason }) => !reason);
  const sourceId =
    picked.sourceId ??
    value?.sourceId ??
    (local ? THIS_SERVER : fits.length === 1 ? fits[0]!.id : "");
  const own = sources.find(({ id }) => id === sourceId);
  const bucket = (
    picked.bucket ??
    (value?.sourceId === sourceId ? value.bucket : own?.bucket) ??
    ""
  ).trim();

  const here = sourceId === THIS_SERVER;
  const ready = Boolean(options) && value !== undefined;
  const placeId = !ready
    ? undefined
    : here
      ? null
      : value?.sourceId === sourceId && value.bucket === bucket
        ? value.id
        : undefined;

  const change = async (place: StoragePlaceDto | null): Promise<boolean> => {
    try {
      await onChange(place);
      return true;
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("storage.saveFailed")),
      );
      return false;
    }
  };

  const run = async (): Promise<StoragePlaceDto | undefined> => {
    if (!own || own.reason || !bucket) return undefined;
    const done = await test.runTest(
      () => Promise.resolve({ sourceId, bucket }),
      { closeOnSuccess: true },
    );
    if (!done) return undefined;
    const place = { id: done.id, sourceId, sourceName: own.name, bucket };
    if (!(await change(place))) return undefined;
    setPicked({});
    const count = (done.test.result as { files?: number } | null)?.files;
    setFiles({ id: done.id, count: count ?? 0 });
    return place;
  };

  return {
    options,
    failed,
    ready,
    local,
    sources,
    sourceId,
    bucket: picked.bucket ?? bucket,
    /** In force, but closed to the person who looks at it. */
    foreign: value && value.sourceId === sourceId && !own ? value : null,
    source: own,
    here,
    /** The tested bucket; null: this server; undefined: none usable yet. */
    placeId,
    files: placeId && files?.id === placeId ? files.count : null,
    /** Files can be taken, after a test if need be. */
    possible:
      placeId !== undefined ||
      Boolean(ready && own && !own.reason && bucket),
    test,
    setSource: (next: string) => {
      setPicked({ sourceId: next });
      if (next === THIS_SERVER && value) void change(null);
    },
    setBucket: (next: string) => setPicked({ sourceId, bucket: next }),
    runTest: () => void run(),
    /** The place to use, tested now if need be; undefined when that failed. */
    ensure: async (): Promise<StoragePlaceDto | null | undefined> =>
      placeId === undefined ? run() : here ? null : value,
  };
}
