import * as React from "react";

import { copyText } from "@workspace/ui/lib/copy-text";

/** Something to paste elsewhere, with a button that copies it. */
export function CopyCode({
  code,
  label,
  done,
}: {
  code: string;
  label: string;
  done: string;
}) {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(id);
  }, [copied]);
  return (
    <div className="pl-code">
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={() => void copyText(code).then(() => setCopied(true))}
      >
        {copied ? done : label}
      </button>
    </div>
  );
}
