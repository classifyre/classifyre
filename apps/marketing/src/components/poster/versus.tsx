import * as React from "react";

import { getPosters } from "@site/src/content/posters";
import type { TopicComparison } from "@site/src/content/topics/types";
import type { Locale } from "@site/src/lib/locale";
import { Band, BandHead, Choices } from "@site/src/components/poster/band";

/** The honest answer first: who should take the other tool, and who ours. */
export function WhichOne({
  chooseWhen,
  title,
  children,
}: {
  chooseWhen: NonNullable<TopicComparison["chooseWhen"]>;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="wo-head">
        <h2 id="decision-title" className="pb-h2">
          {title}
        </h2>
        {children}
      </div>
      <div className="wo">
        {[chooseWhen.them, chooseWhen.us].map((side) => (
          <div key={side.heading}>
            <h3>{side.heading}</h3>
            <ul>
              {side.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

/** Drops the "01 · " some of the copy numbers its steps with. */
const plain = (step: string) => step.replace(/^\d+\s*[·.]\s*/, "");

/** Both architectures side by side, walked through one step at a time. */
export function Versus({
  locale,
  architecture,
}: {
  locale: Locale;
  architecture: NonNullable<TopicComparison["architecture"]>;
}) {
  const copy = getPosters(locale).versus;
  const [step, setStep] = React.useState(0);
  const count = Math.max(
    architecture.them.flow.length,
    architecture.us.flow.length,
  );

  return (
    <Band titleId="arch-title" tone="ink">
      <BandHead
        id="arch-title"
        title={architecture.title}
        lede={architecture.lede}
      />
      <Choices
        label={copy.follow}
        items={Array.from({ length: count }, (_, id) => ({
          id,
          name: `${copy.step} ${id + 1}`,
        }))}
        value={step}
        onChange={setStep}
      />
      <div className="vs">
        {[architecture.them, architecture.us].map((side) => (
          <div key={side.name}>
            <h3>{side.name}</h3>
            <ol>
              {side.flow.map((item, index) => (
                <li key={item.step} data-on={index === step ? "" : undefined}>
                  <b>{plain(item.step)}</b>
                  <p>{item.detail}</p>
                </li>
              ))}
            </ol>
            <p className="vs-end">{side.takeaway}</p>
          </div>
        ))}
      </div>
    </Band>
  );
}

/** The tear-off calendar on the Purview page. */
export function Calendar({ locale }: { locale: Locale }) {
  const copy = getPosters(locale).versus.calendar;
  return (
    <div className="cal">
      <span>{copy.month}</span>
      <b>{copy.day}</b>
      <p>{copy.say}</p>
    </div>
  );
}
