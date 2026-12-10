import path from 'node:path';
import { env, pipeline } from '@huggingface/transformers';

const model = process.env.EMBEDDING_MODEL ?? 'Xenova/all-MiniLM-L6-v2';
const revision =
  process.env.EMBEDDING_MODEL_REVISION ??
  '751bff37182d3f1213fa05d7196b954e230abad9';

const MAX_ATTEMPTS = Number(process.env.EMBEDDING_CACHE_RETRIES ?? '5');
const INITIAL_DELAY_MS = 3_000;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function warmup(cacheDir: string, allowRemote: boolean): Promise<void> {
  // Match transformers-embedding.worker.ts: in offline mode, point directly at
  // the cached revision directory so Transformers.js v4 loads the tokenizer
  // without remote discovery.
  const modelSource = allowRemote
    ? model
    : path.resolve(cacheDir, model, revision);
  const effectiveRevision = allowRemote ? revision : 'main';

  const extractor = await pipeline('feature-extraction', modelSource, {
    revision: effectiveRevision,
    dtype: 'q8',
    device: 'cpu',
    local_files_only: !allowRemote,
  });
  await extractor(['classifyre embedding cache warmup'], {
    pooling: 'mean',
    normalize: true,
  });
}

async function main() {
  const cacheDir = process.env.EMBEDDING_CACHE_DIR ?? '.cache/transformers';
  const allowRemote = process.env.EMBEDDING_ALLOW_REMOTE_MODELS !== 'false';
  env.cacheDir = cacheDir;
  env.allowRemoteModels = allowRemote;

  const attempts = allowRemote ? Math.max(1, MAX_ATTEMPTS) : 1;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await warmup(cacheDir, allowRemote);
      return;
    } catch (error) {
      lastError = error;
      if (attempt >= attempts) break;
      const delayMs = INITIAL_DELAY_MS * 2 ** (attempt - 1);
      console.warn(
        `Embedding cache warmup attempt ${attempt}/${attempts} failed (${String(error)}); retrying in ${delayMs}ms...`,
      );
      await sleep(delayMs);
    }
  }
  throw lastError;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
