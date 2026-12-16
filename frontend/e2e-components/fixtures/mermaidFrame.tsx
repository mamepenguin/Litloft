/**
 * A note with a mermaid diagram above an ordinary code block, so the diagram's
 * frame can be measured against the code block before the diagram renders.
 */

import { useEffect, useState, type ReactElement } from "react";
import { NextIntlClientProvider } from "next-intl";

import enMessages from "@/messages-core/en.json";
import { MarkdownPreview } from "@/components/MarkdownPreview";

export const MERMAID_SOURCE = "flowchart LR\n  Alpha-->Bravo\n  Bravo-->Charlie";

const NOTE = [
  "Before the diagram.",
  "",
  "```mermaid",
  MERMAID_SOURCE,
  "```",
  "",
  "```text",
  "plain code block",
  "```",
  "",
  "After the code.",
].join("\n");

declare global {
  interface Window {
    __mermaidReopen?: () => void;
  }
}

/** `__mermaidReopen()` mounts the note afresh, as opening it again in the tab does. */
export function MermaidFrameArrangement(): ReactElement {
  const [mountId, setMountId] = useState(0);
  useEffect(() => {
    window.__mermaidReopen = () => setMountId((n) => n + 1);
  }, []);
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <div className="bg-bg-primary" id="mermaid-frame-host">
        <MarkdownPreview key={mountId} source={NOTE} chrome />
      </div>
    </NextIntlClientProvider>
  );
}
