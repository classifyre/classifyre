import { splitTicks } from "@/lib/ticked-text";

/** A message whose `names` show as code, the way the server writes them. */
export function TickedText({ text }: { text: string }) {
  return (
    <>
      {splitTicks(text).map((part, index) =>
        part.code ? (
          <code key={index} className="font-mono text-[0.95em]">
            {part.text}
          </code>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}
