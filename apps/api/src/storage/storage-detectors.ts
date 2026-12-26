import type { PrismaClient } from '@prisma/client';

interface Detector {
  type?: string;
  enabled?: boolean;
  custom_detector_key?: string;
}
interface Detecting {
  detectors?: unknown;
  custom_detectors?: unknown;
}

const list = <T>(value: unknown) => (Array.isArray(value) ? value : []) as T[];

const keyOf = ({ type, custom_detector_key }: Detector) =>
  `${String(type ?? '')
    .trim()
    .toUpperCase()} ${custom_detector_key ?? ''}`.trim();

/** The detectors of an S3 source that read every result kept in it. */
export function storageDetectors(config: unknown): {
  detectors: Detector[];
  custom: string[];
} {
  const { detectors, custom_detectors } = (config ?? {}) as Detecting;
  return {
    detectors: list<Detector>(detectors).filter(
      (detector) => detector?.type && detector.enabled !== false,
    ),
    custom: list<string>(custom_detectors).map(String),
  };
}

/**
 * The detectors of a workflow with those of its storage. The owner of the
 * workflow adds to them and takes none away: for one that both name, the
 * settings of the storage count.
 */
export function withStorageDetectors<T extends Record<string, unknown>>(
  recipe: T,
  storage: unknown,
): T {
  const { detectors, custom } = storageDetectors(storage);
  if (!detectors.length && !custom.length) return recipe;
  const given = new Set(detectors.map(keyOf));
  return {
    ...recipe,
    detectors: [
      ...detectors,
      ...list<Detector>(recipe.detectors).filter(
        (detector) => !given.has(keyOf(detector)),
      ),
    ],
    custom_detectors: [
      ...new Set([...custom, ...list<string>(recipe.custom_detectors)]),
    ],
  };
}

/** The S3 source behind a place, with what it is scanned with. */
export async function storageOf(
  db: Pick<PrismaClient, 'storagePlace'>,
  placeId: string | null,
): Promise<{ id: string; name: string; config: unknown } | null> {
  if (!placeId) return null;
  const place = await db.storagePlace.findUnique({
    where: { id: placeId },
    select: { source: { select: { id: true, name: true, config: true } } },
  });
  return (
    place && { ...place.source, name: place.source.name ?? place.source.id }
  );
}
