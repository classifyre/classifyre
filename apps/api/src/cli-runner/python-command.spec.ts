import {
  buildPythonCommandPrefix,
  getVenvPython,
  resolveVenvPath,
  shellEscape,
} from './python-command';

describe('python-command', () => {
  describe('resolveVenvPath', () => {
    it('defaults to <cliPath>/.venv when VENV_PATH is unset', () => {
      expect(resolveVenvPath('/app/apps/cli', {})).toBe('/app/apps/cli/.venv');
    });

    it('honours VENV_PATH when configured', () => {
      expect(
        resolveVenvPath('/app/apps/cli', { VENV_PATH: '/opt/venv/' }),
      ).toBe('/opt/venv/');
    });
  });

  describe('getVenvPython', () => {
    it('resolves POSIX and Windows interpreter paths', () => {
      expect(getVenvPython('/opt/venv', 'linux')).toBe('/opt/venv/bin/python');
      expect(getVenvPython('/opt/venv', 'darwin')).toBe('/opt/venv/bin/python');
      expect(getVenvPython('/opt/venv', 'win32')).toContain('python.exe');
    });
  });

  describe('buildPythonCommandPrefix', () => {
    it('invokes the venv interpreter directly when it exists on disk', () => {
      const checked: string[] = [];
      const prefix = buildPythonCommandPrefix('/app/apps/cli/.venv', {
        platform: 'linux',
        exists: (target) => {
          checked.push(target);
          return true;
        },
      });

      expect(checked).toEqual(['/app/apps/cli/.venv/bin/python']);
      expect(prefix).toBe("'/app/apps/cli/.venv/bin/python' ");
    });

    it('falls back to uv run without --no-sync or a missing --python path when the venv is absent', () => {
      const prefix = buildPythonCommandPrefix('/tmp/missing-venv', {
        platform: 'linux',
        exists: () => false,
      });

      expect(prefix).toBe(
        "UV_PROJECT_ENVIRONMENT='/tmp/missing-venv' uv run --frozen --no-dev python ",
      );
      expect(prefix).not.toContain('--no-sync');
      expect(prefix).not.toContain('--python');
    });

    it('shell-escapes single quotes in venv paths in both branches', () => {
      const direct = buildPythonCommandPrefix("/tmp/user's/.venv", {
        platform: 'linux',
        exists: () => true,
      });
      const fallback = buildPythonCommandPrefix("/tmp/user's/.venv", {
        platform: 'linux',
        exists: () => false,
      });

      expect(direct).toBe(`${shellEscape("/tmp/user's/.venv/bin/python")} `);
      expect(fallback).toBe(
        `UV_PROJECT_ENVIRONMENT=${shellEscape("/tmp/user's/.venv")} uv run --frozen --no-dev python `,
      );
    });
  });
});
