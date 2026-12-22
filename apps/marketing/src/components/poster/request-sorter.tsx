import { Check, X } from "lucide-react";

import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { DemoPanel } from "@site/src/components/poster/demo-panel";

/**
 * Four access requests against the limits of the approval agent. The list of
 * limits is the documented one (Data Product Consent Reviewer).
 */
export function RequestSorter({ locale }: { locale: Locale }) {
  const copy = getPosters(locale).sorter;
  const passes = (index: number) => copy.requests[index]?.fails.length === 0;

  return (
    <DemoPanel
      label={copy.label}
      sceneLabel={copy.sceneLabel}
      items={copy.requests.map((request, index) => ({
        name: request.name,
        say: (
          <p>
            <b>{passes(index) ? copy.approved : copy.asked}.</b>{" "}
            {passes(index) ? copy.approvedSay : copy.askedSay}
          </p>
        ),
      }))}
      below={(state) => (
        <ul className="rs-checks">
          {copy.checks.map((check, index) => {
            const ok = !copy.requests[state]?.fails.some(
              (fail) => fail === index,
            );
            const Icon = ok ? Check : X;
            return (
              <li key={check} data-ok={ok ? "" : undefined}>
                <Icon aria-hidden="true" strokeWidth={4} />
                {check}
              </li>
            );
          })}
        </ul>
      )}
      create={(canvas, options) =>
        import("@site/src/components/poster/agent-scene").then(
          async ({ createAgent }) => {
            const cards = copy.requests.map((request, index) => ({
              ask: request.name,
              answer: passes(index) ? copy.approved : copy.asked,
              note: request.why,
              kind: passes(index) ? ("ok" as const) : ("you" as const),
            }));
            const [first = { ask: "", answer: "", note: "", kind: "ok" }] =
              cards;
            let now = options.state;
            const scene = await createAgent(
              canvas,
              { name: copy.agent, card: cards[now] ?? first },
              { still: options.still, aside: () => false },
            );
            return {
              run: scene.run,
              dispose: scene.dispose,
              set(state) {
                const card = cards[state];
                if (state === now || !card) return;
                now = state;
                scene.play(card);
              },
            };
          },
        )
      }
      note={copy.note}
    />
  );
}
