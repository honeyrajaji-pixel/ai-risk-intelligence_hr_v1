"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Send,
  Bot,
  Copy,
  Check,
  ShieldAlert,
  TrendingUp,
  Globe,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

/* ── types ──────────────────────────────────────────────── */
interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Array<{ title: string; url?: string }>;
}

/* ── suggested prompts ──────────────────────────────────── */
const SUGGESTED_PROMPTS = [
  {
    icon: ShieldAlert,
    label: "Top Critical Risks",
    prompt: "What are the top critical risks in my portfolio right now?",
  },
  {
    icon: TrendingUp,
    label: "Recent Trends",
    prompt: "Summarize the risk trends from the last 7 days.",
  },
  {
    icon: Globe,
    label: "Regulatory Exposure",
    prompt: "Which regulatory risks have the highest severity this week?",
  },
  {
    icon: Zap,
    label: "Fraud Signals",
    prompt: "Are there any emerging fraud signals I should be aware of?",
  },
] as const;

/* ── component ──────────────────────────────────────────── */
export default function CopilotPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /* auto-scroll on new messages */
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  /* ── core send logic (SSE streaming) ──────────────────── */
  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim() || loading) return;

      const userMsg: Message = {
        id: `user-${Date.now()}`,
        role: "user",
        content: content.trim(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setLoading(true);

      try {
        const response = await fetch("/api/v1/copilot/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: userMsg.content }),
        });

        if (!response.ok) throw new Error("Chat request failed");

        const contentType = response.headers.get("content-type");
        if (contentType?.includes("text/event-stream")) {
          const reader = response.body?.getReader();
          const decoder = new TextDecoder();
          let assistantContent = "";
          const assistantId = `assistant-${Date.now()}`;

          setMessages((prev) => [
            ...prev,
            { id: assistantId, role: "assistant", content: "" },
          ]);

          if (reader) {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              const chunk = decoder.decode(value, { stream: true });
              const lines = chunk.split("\n");
              for (const line of lines) {
                if (line.startsWith("data: ")) {
                  try {
                    const data = JSON.parse(line.slice(6));
                    if (data.content) {
                      assistantContent += data.content;
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.id === assistantId
                            ? { ...m, content: assistantContent }
                            : m
                        )
                      );
                    }
                  } catch {
                    /* ignore malformed SSE chunks */
                  }
                }
              }
            }
          }
        } else {
          const data = await response.json();
          setMessages((prev) => [
            ...prev,
            {
              id: `assistant-${Date.now()}`,
              role: "assistant",
              content:
                data.response || data.message || "I processed your request.",
              sources: data.sources,
            },
          ]);
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `error-${Date.now()}`,
            role: "assistant",
            content:
              "Sorry, I encountered an error. Please make sure the backend is running and the OpenAI API key is configured.",
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading]
  );

  /* ── form submit wrapper ──────────────────────────────── */
  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const content = input.trim();
      if (!content) return;
      setInput("");
      // Reset textarea height
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      await sendMessage(content);
    },
    [input, sendMessage]
  );

  /* ── copy to clipboard ────────────────────────────────── */
  const handleCopy = useCallback((content: string, id: string) => {
    navigator.clipboard.writeText(content).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }, []);

  /* ── textarea auto-resize ─────────────────────────────── */
  const handleTextareaChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setInput(e.target.value);
      e.target.style.height = "auto";
      e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
    },
    []
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit(e as unknown as React.FormEvent);
      }
    },
    [handleSubmit]
  );

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col">
      {/* ── Page header ────────────────────────────────────── */}
      <div className="mb-4 flex items-center gap-3">
        <div className="rounded-lg bg-primary/10 p-2">
          <Bot className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            AI Risk Copilot
          </h1>
          <p className="text-sm text-muted-foreground">
            Ask questions about risks, trends, and regulations
          </p>
        </div>
      </div>

      {/* ── Chat area ──────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto rounded-lg border border-border bg-card/50 p-4 sm:p-6">
        {messages.length === 0 && !loading ? (
          /* ── Empty state with suggested prompts ────────── */
          <div className="flex h-full flex-col items-center justify-center gap-8 py-8">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
                <Bot className="h-7 w-7 text-primary" />
              </div>
              <h2 className="text-lg font-semibold text-foreground">
                How can I help you today?
              </h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                Ask me anything about your risk landscape — top threats,
                regulatory trends, or emerging fraud signals.
              </p>
            </div>

            <div className="grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
              {SUGGESTED_PROMPTS.map(({ icon: Icon, label, prompt }) => (
                <button
                  key={label}
                  onClick={() => sendMessage(prompt)}
                  className="flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-primary/40 hover:bg-primary/5"
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {label}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {prompt}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* ── Message list ─────────────────────────────── */
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.map((msg) =>
              msg.role === "user" ? (
                /* User bubble — right-aligned pill */
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[75%] rounded-2xl bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                    {msg.content}
                  </div>
                </div>
              ) : (
                /* Assistant bubble — left-aligned with markdown */
                <div key={msg.id} className="flex gap-3">
                  <div className="mt-1 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <Bot className="h-4 w-4 text-primary" />
                  </div>
                  <div className="group relative min-w-0 flex-1">
                    <div
                      className={cn(
                        "copilot-prose prose prose-sm max-w-none",
                        "rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-3"
                      )}
                    >
                      {msg.content ? (
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            pre: ({ children }) => (
                              <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">
                                {children}
                              </pre>
                            ),
                            code: ({
                              children,
                              className,
                              ...props
                            }) => {
                              const isBlock = className?.includes("language-");
                              return isBlock ? (
                                <code
                                  className="text-xs font-mono"
                                  {...props}
                                >
                                  {children}
                                </code>
                              ) : (
                                <code
                                  className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono before:content-none after:content-none"
                                  {...props}
                                >
                                  {children}
                                </code>
                              );
                            },
                            a: ({ href, children }) => (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary underline decoration-primary/30 hover:decoration-primary"
                              >
                                {children}
                              </a>
                            ),
                          }}
                        >
                          {msg.content}
                        </ReactMarkdown>
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          Thinking…
                        </span>
                      )}
                    </div>

                    {/* Copy button — visible on hover */}
                    {msg.content && msg.id !== "welcome" && (
                      <button
                        onClick={() => handleCopy(msg.content, msg.id)}
                        className="absolute -bottom-3 right-2 flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100 hover:text-foreground"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-green-500" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                    )}

                    {/* Sources */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {msg.sources.map((s, i) => (
                          <span
                            key={i}
                            className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-muted-foreground"
                          >
                            {s.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}

            {/* Typing indicator — three bouncing dots */}
            {loading && (
              <div className="flex gap-3">
                <div className="mt-1 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <Bot className="h-4 w-4 text-primary" />
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-4">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.3s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.15s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/60" />
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* ── Input bar ──────────────────────────────────────── */}
      <form onSubmit={handleSubmit} className="mt-3">
        <div className="flex items-end gap-2 rounded-xl border border-border bg-card px-4 py-3 transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring/30">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            placeholder="Ask about risks, trends, or regulations..."
            rows={1}
            className="flex-1 resize-none bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            style={{ maxHeight: "120px" }}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className={cn(
              "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition",
              "bg-primary text-primary-foreground hover:bg-primary/90",
              "disabled:cursor-not-allowed disabled:opacity-40"
            )}
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1.5 text-center text-xs text-muted-foreground/50">
          AI responses may not always be accurate. Verify critical information.
        </p>
      </form>
    </div>
  );
}
