import { SemanticApiError } from "@/lib/semantic-api";

export interface PickedFile {
  name: string;
  content: string;
}

/** Why the API does not read a file at all (`ossie-read.ts`). */
export const FILE_PROBLEMS = [
  "too_large",
  "not_yaml",
  "not_ossie",
  "old_version",
  "other_version",
  "invalid",
  "other_kind",
  "twice",
  "no_model",
] as const;

export interface FileProblem {
  /** One of `FILE_PROBLEMS`, or none: then the message says it. */
  code: string | null;
  message: string;
  details: string[];
  /** Which of several files. */
  file: string | null;
}

/** What a refused import says, whichever client sent it. */
export async function fileProblemOf(
  cause: unknown,
  fallback: string,
): Promise<FileProblem> {
  let body: unknown = null;
  if (cause instanceof SemanticApiError) body = cause.body;
  else if (cause && typeof cause === "object" && "response" in cause) {
    body = await (cause as { response: Response }).response
      .clone()
      .json()
      .catch(() => null);
  }
  const { code, message, details, file } = (
    body && typeof body === "object" ? body : {}
  ) as Record<string, unknown>;
  const text = Array.isArray(message) ? message.join(" ") : message;
  return {
    code: typeof code === "string" ? code : null,
    message:
      typeof text === "string" && text
        ? text
        : cause instanceof Error && !("response" in cause)
          ? cause.message
          : fallback,
    details: Array.isArray(details)
      ? details.filter((one): one is string => typeof one === "string")
      : [],
    file: typeof file === "string" ? file : null,
  };
}

/** Which format of the glossary a file is in, by its name and first words. */
export function glossaryFormatOf({
  name,
  content,
}: PickedFile): "csv" | "skos" | "ossie" {
  if (/\.csv$/i.test(name)) return "csv";
  if (/\.ya?ml$/i.test(name)) return "ossie";
  return /"@(?:context|graph|id)"/.test(content.slice(0, 20_000))
    ? "skos"
    : /"(?:concepts|datasets|concept_mappings|semantic_model)"/.test(content)
      ? "ossie"
      : "skos";
}
