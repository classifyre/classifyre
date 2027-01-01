import { existsSync } from 'node:fs';
import path from 'node:path';

export function shellEscape(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * Resolve the CLI virtualenv path, honouring a deployment's `VENV_PATH`
 * override when set.
 */
export function resolveVenvPath(
  cliPath: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (env.VENV_PATH) {
    return path.normalize(env.VENV_PATH);
  }
  return path.join(cliPath, '.venv');
}

export function getVenvPython(
  venvPath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  return platform === 'win32'
    ? path.join(venvPath, 'Scripts', 'python.exe')
    : path.join(venvPath, 'bin', 'python');
}

/**
 * Build the Python invocation prefix for CLI commands.
 *
 * When the pre-built virtualenv interpreter already exists on disk (always
 * true in the Docker/all-in-one and Kubernetes images, and after `uv sync`
 * locally), invoke it directly instead of going through `uv run --frozen
 * --no-dev`. `uv run` without `--no-sync` re-validates the entire lockfile
 * and strips baked optional groups on every scan, adding seconds of startup
 * overhead per invocation. Optional groups are still installed on demand by
 * `src/utils/uv_sync.py`.
 *
 * When the virtualenv does not exist yet (e.g. a fresh local checkout before
 * `uv sync`), fall back to `uv run --frozen --no-dev` targeting `venvPath` via
 * `UV_PROJECT_ENVIRONMENT` so `uv` creates and populates it cleanly rather than
 * failing with `--no-sync --python <missing>`.
 */
export function buildPythonCommandPrefix(
  venvPath: string,
  options: {
    exists?: (targetPath: string) => boolean;
    platform?: NodeJS.Platform;
  } = {},
): string {
  const venvPython = getVenvPython(venvPath, options.platform);
  const checkExists = options.exists ?? existsSync;
  if (checkExists(venvPython)) {
    return `${shellEscape(venvPython)} `;
  }
  return `UV_PROJECT_ENVIRONMENT=${shellEscape(venvPath)} uv run --frozen --no-dev python `;
}
