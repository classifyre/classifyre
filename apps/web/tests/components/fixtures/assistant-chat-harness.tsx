"use client";

import * as React from "react";
import {
  AssistantChat,
  type AssistantChatMessage,
  type AssistantChatStep,
} from "@workspace/ui/components/assistant-chat";

/**
 * The embedded chat with a scripted host: a question gets two steps, then
 * an answer with a proposed query. Apply, Not this, Undo and Stop are
 * recorded so the test can read what the chat asked the host to do.
 */
export function AssistantChatHarness() {
  const [messages, setMessages] = React.useState<AssistantChatMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [working, setWorking] = React.useState<{
    steps: AssistantChatStep[];
  } | null>(null);
  const [log, setLog] = React.useState<string[]>([]);
  const timers = React.useRef<number[]>([]);
  const note = (entry: string) => setLog((current) => [...current, entry]);

  const ask = (text: string) => {
    setMessages((current) => [
      ...current,
      { id: `u${current.length}`, role: "user", content: text },
    ]);
    setInput("");
    setWorking({ steps: [] });
    timers.current.push(
      window.setTimeout(
        () =>
          setWorking({
            steps: [
              {
                id: "s1",
                label: "Looking for tables: orders",
                status: "running",
              },
            ],
          }),
        50,
      ),
      window.setTimeout(
        () =>
          setWorking({
            steps: [
              { id: "s1", label: "Looking for tables: orders", status: "done" },
              { id: "s2", label: "Checking the SQL", status: "running" },
            ],
          }),
        150,
      ),
      window.setTimeout(() => {
        setWorking(null);
        setMessages((current) => [
          ...current,
          {
            id: "answer",
            role: "assistant",
            content: "Here is revenue per month.",
            steps: [
              { label: "Looking for tables: orders", status: "done" },
              { label: "Checking the SQL", status: "done" },
            ],
            proposal: {
              status: "pending",
              sql: [
                { kind: "removed", text: "SELECT region" },
                { kind: "added", text: "SELECT region, month" },
                { kind: "same", text: "FROM orders" },
              ],
              fields: [],
              save: null,
              canUndo: false,
              canRedo: false,
            },
          },
        ]);
      }, 600),
    );
  };

  const setStatus = (status: "applied" | "declined" | "undone") =>
    setMessages((current) =>
      current.map((message) =>
        message.proposal
          ? {
              ...message,
              proposal: {
                ...message.proposal,
                status,
                canUndo: status === "applied",
                canRedo: status === "undone",
              },
            }
          : message,
      ),
    );

  return (
    <div style={{ width: 360, height: 560 }}>
      <AssistantChat
        subject="Revenue by region"
        subjectState="draft"
        greeting={{
          text: "Nothing is on the canvas yet.",
          suggestions: [
            {
              id: "find",
              label: "Which tables could answer this?",
              onSelect: () => ask("Which tables could answer this?"),
            },
            {
              id: "columns",
              label: "Start from the columns",
              onSelect: () => setInput("I need these columns: "),
            },
          ],
        }}
        earlier={[
          { id: "old", title: "Revenue last quarter", when: "2 days ago" },
        ]}
        onOpenEarlier={(id) => note(`open:${id}`)}
        onNewChat={messages.length ? () => setMessages([]) : undefined}
        messages={messages}
        working={working}
        input={input}
        onInputChange={setInput}
        onSend={() => ask(input)}
        onStop={() => {
          timers.current.forEach((timer) => window.clearTimeout(timer));
          timers.current = [];
          setWorking(null);
          note("stop");
        }}
        placeholder="Ask about this canvas…"
        onApply={(id) => {
          note(`apply:${id}`);
          setStatus("applied");
        }}
        onDecline={(id) => {
          note(`decline:${id}`);
          setStatus("declined");
        }}
        onUndo={(id) => {
          note(`undo:${id}`);
          setStatus("undone");
        }}
      />
      <output data-testid="harness-log">{log.join(",")}</output>
    </div>
  );
}
