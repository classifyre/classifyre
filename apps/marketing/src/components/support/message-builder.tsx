import * as React from "react";

import { copyText } from "@workspace/ui/lib/copy-text";

import type { SupportCopy } from "@site/src/content/support";
import { contactEmail } from "@site/src/lib/site";
import { SlabButton } from "@site/src/components/poster/slab-button";

type Picked = Readonly<Record<string, readonly number[]>>;

/** The letter so far, as it goes into the mail. */
function compose(words: SupportCopy["write"], picked: Picked): string {
  const parts = words.groups.map((group) => {
    const chosen = (picked[group.id] ?? []).map((n) => group.options[n]!);
    if (!chosen.length) return `${group.line.trim()} ${words.blank}`;
    return group.many
      ? `${group.line}\n${chosen.map((one) => `- ${one}`).join("\n")}`
      : `${group.line}${chosen[0]}`;
  });
  return [words.hello, ...parts, `${words.more}\n`].join("\n\n");
}

/**
 * A letter that is clicked together, not typed. It stays in the browser: the
 * reader's own mail program sends it, so there is no form and nothing is kept.
 */
export function MessageBuilder({ words }: { words: SupportCopy["write"] }) {
  const [picked, setPicked] = React.useState<Picked>({});
  const [copied, setCopied] = React.useState(false);
  const text = compose(words, picked);
  const mail = `mailto:${contactEmail}?subject=${encodeURIComponent(words.subject)}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`;

  React.useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(id);
  }, [copied]);

  const pick = (group: string, option: number, many: boolean) =>
    setPicked((before) => {
      const now = before[group] ?? [];
      const on = now.includes(option);
      return {
        ...before,
        [group]: on
          ? now.filter((n) => n !== option)
          : many
            ? [...now, option].sort((a, b) => a - b)
            : [option],
      };
    });

  return (
    <div className="mb">
      <div className="mb-ask">
        {words.groups.map((group) => (
          <div key={group.id} role="group" aria-labelledby={`mb-${group.id}`}>
            <h3 id={`mb-${group.id}`}>{group.name}</h3>
            <div className="pb-choices">
              {group.options.map((option, n) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={(picked[group.id] ?? []).includes(n)}
                  onClick={() => pick(group.id, n, group.many)}
                >
                  <span>{option}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mb-letter">
        <p className="mb-to">
          <b>{words.to}</b> {contactEmail}
        </p>
        <div className="mb-text" role="status" aria-label={words.letter}>
          <p>{words.hello}</p>
          {words.groups.map((group) => {
            const chosen = picked[group.id] ?? [];
            return (
              <div key={group.id}>
                <p>
                  {group.line}
                  {group.many || !chosen.length ? null : (
                    <mark>{group.options[chosen[0]!]}</mark>
                  )}
                  {chosen.length ? null : (
                    <span className="mb-blank" aria-hidden="true" />
                  )}
                </p>
                {group.many && chosen.length ? (
                  <ul>
                    {chosen.map((n) => (
                      <li key={n}>
                        <mark>{group.options[n]}</mark>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mb-go">
          <SlabButton href={mail}>{words.send}</SlabButton>
          <button
            type="button"
            className="mb-copy"
            onClick={() => void copyText(text).then(() => setCopied(true))}
          >
            <span aria-live="polite">{copied ? words.copied : words.copy}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
