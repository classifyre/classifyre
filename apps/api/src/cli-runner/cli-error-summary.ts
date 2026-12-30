const TRACEBACK = /^Traceback \(most recent call last\):?/i;
const LOGGED = /^(?:ERROR|CRITICAL|FATAL):\S*\s+(.+)$/i;
const ANY_LOG = /^(?:DEBUG|INFO|WARNING|ERROR|CRITICAL|FATAL):/i;
const MAX_CHARS = 1000;

/**
 * The one line of a scan's output that says what went wrong: the error it
 * logged last, else the exception at the end of a traceback, else its last
 * words. A traceback itself never explains anything to the people who read
 * this, and cut off in the middle it hides the only line that does.
 */
export function cliErrorSummary(output: string): string | undefined {
  // The platform's own word on how the job ended comes last, and counts more
  // than anything the program complained about on its way.
  const gone = /^Kubernetes Job \S+ was not found\..*$/m.exec(output ?? '');
  if (gone) return gone[0];

  const lines = output.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const logged = LOGGED.exec(lines[i].trim());
    if (logged) return logged[1].slice(0, MAX_CHARS);
    if (!TRACEBACK.test(lines[i].trim())) continue;
    return (loggedWith(lines, i) ?? exceptionOf(lines, i))?.slice(0, MAX_CHARS);
  }
  const last = lines
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-3)
    .join('\n');
  return last.length > 5 && !/^INFO:/i.test(last)
    ? last.slice(0, MAX_CHARS)
    : undefined;
}

/** The error logged with this traceback, or with the first of its chain. */
function loggedWith(
  lines: readonly string[],
  traceback: number,
): string | undefined {
  for (let i = traceback - 1; i >= 0; i--) {
    if (!ANY_LOG.test(lines[i])) continue;
    const next = lines.slice(i + 1).find((line) => line.trim());
    return TRACEBACK.test(next?.trim() ?? '')
      ? LOGGED.exec(lines[i].trim())?.[1]
      : undefined;
  }
  return undefined;
}

/** `requests.exceptions.ConnectionError: …`: the first line after the frames. */
function exceptionOf(
  lines: readonly string[],
  traceback: number,
): string | undefined {
  return lines
    .slice(traceback + 1)
    .find((line) => line.trim() && !/^\s/.test(line))
    ?.trim();
}
