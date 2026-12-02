import Anthropic from "@anthropic-ai/sdk";
import { Resend } from "resend";
import { TAEL_SYSTEM_PROMPT } from "../../_components/agent/knowledge";

// The site's Tael Agent. Prefers Claude direct (Anthropic SDK) and falls back to
// OpenRouter (OpenAI-compatible) when there's no Anthropic key *or* when Claude
// fails before answering — the same direct-then-fallback shape the dashboard
// agents use. Either way it streams the reply back as plain UTF-8 text deltas,
// which the widget appends to the assistant message.
// Node runtime: this route reads a server-only key and uses Resend (not edge-safe).
export const runtime = "nodejs";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
// Swap the model with one env var (any OpenRouter slug), no code change.
// Same model as the direct path, so the answer reads the same whichever
// provider served it. The previous default (google/gemini-2.5-flash) was
// retired by OpenRouter and 404s — check openrouter.ai/models before changing.
const MODEL = process.env.OPENROUTER_MODEL ?? "anthropic/claude-haiku-4.5";
// Same default as @tael/claude: the cheapest current Claude, which is the right
// tier for short, high-volume support answers.
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL?.trim() || "claude-haiku-4-5";
// Support answers are short; capping output keeps latency + cost down.
const MAX_TOKENS = 500;

interface AgentMessage {
  role: "user" | "assistant";
  content: string;
}

interface AgentRequestBody {
  messages: AgentMessage[];
}

interface StreamChunk {
  choices?: { delta?: { content?: string } }[];
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;

/**
 * When a visitor drops their email, forward it to the Tael team (fire-and-forget)
 * with the recent conversation so they can follow up on an issue or a meeting.
 * Reuses the same Resend config as the waitlist; no config → silently skipped.
 */
async function notifyTeam(email: string, messages: AgentMessage[]) {
  const apiKey = process.env.RESEND_API_KEY;
  const notify = process.env.AGENT_NOTIFY_EMAIL ?? process.env.WAITLIST_NOTIFY_EMAIL;
  const from = process.env.WAITLIST_FROM_EMAIL ?? "Tael <onboarding@resend.dev>";
  if (!apiKey || !notify) return;
  // Topic for the subject = the visitor's first message; full transcript in the body.
  const firstUser = messages.find((m) => m.role === "user")?.content.trim() ?? "";
  const topic = firstUser.replace(/\s+/g, " ").slice(0, 70);
  const transcript = messages
    .map((m) => `${m.role === "user" ? "Visitor" : "Tael"}: ${m.content}`)
    .join("\n");
  try {
    await new Resend(apiKey).emails.send({
      from,
      to: notify,
      replyTo: email,
      subject: topic ? `Tael lead: ${email} — ${topic}` : `Tael lead: ${email}`,
      text: `A visitor left their email in the Tael assistant — the team should follow up.\n\nEmail: ${email}\n\nFull conversation:\n${transcript}`,
    });
  } catch (error) {
    console.error("[agent] team notification failed:", error);
  }
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function POST(request: Request) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!anthropicKey && !openRouterKey) {
    return new Response(
      JSON.stringify({
        error: "The assistant isn't configured yet (set ANTHROPIC_API_KEY or OPENROUTER_API_KEY).",
      }),
      { status: 503, headers: { "content-type": "application/json" } },
    );
  }

  const body = (await request.json().catch(() => null)) as AgentRequestBody | null;
  const messages = body?.messages;
  if (!messages?.length || messages[messages.length - 1]?.role !== "user") {
    return new Response(JSON.stringify({ error: "The last message must be from the user." }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  // If the visitor dropped their email, forward it to the team (non-blocking).
  const lastUser = messages[messages.length - 1];
  const emailMatch = lastUser?.content.match(EMAIL_RE);
  if (emailMatch) void notifyTeam(emailMatch[0], messages);

  // Last 20 turns is plenty of context and keeps cost predictable.
  const recent = messages.slice(-20);

  // Claude direct when a key is set. If Claude fails before it has produced any
  // text — a revoked key, a bad model name, an outage — fall through to
  // OpenRouter rather than showing the visitor an error. Presence of a key is
  // not proof it works, and the widget is the first thing a visitor touches.
  if (anthropicKey) {
    const claude = await streamFromClaude(anthropicKey, recent);
    if (claude) return claude;
    if (!openRouterKey) {
      return textResponse("Sorry, the assistant is unavailable right now. Please try again.");
    }
    console.warn("[agent] falling back to openrouter");
  }

  const chatMessages = [
    { role: "system", content: TAEL_SYSTEM_PROMPT },
    ...recent.map((m) => ({ role: m.role, content: m.content })),
  ];

  let upstream: Response;
  try {
    upstream = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${openRouterKey}`,
        "content-type": "application/json",
        // Optional attribution shown on OpenRouter; harmless if ignored.
        "HTTP-Referer": "https://taelprotocol.xyz",
        "X-Title": "Tael Agent",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: chatMessages,
        stream: true,
        max_tokens: MAX_TOKENS,
        temperature: 0.4,
      }),
    });
  } catch (error) {
    console.error("[agent] openrouter request failed:", error);
    return textResponse("Sorry, something went wrong on my end. Please try again.");
  }

  if (!upstream.ok || !upstream.body) {
    console.error(
      "[agent] openrouter error:",
      upstream.status,
      await upstream.text().catch(() => ""),
    );
    return textResponse("Sorry, the assistant is unavailable right now. Please try again.");
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      const reader = upstream.body!.getReader();
      let buffer = "";
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          // OpenRouter streams OpenAI-style SSE: `data: {json}\n\n`, `data: [DONE]`.
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const chunk = JSON.parse(data) as StreamChunk;
              const text = chunk.choices?.[0]?.delta?.content;
              if (text) controller.enqueue(encoder.encode(text));
            } catch {
              // ignore keep-alive comments / partial frames
            }
          }
        }
        controller.close();
      } catch (error) {
        console.error("[agent] stream failed:", error);
        controller.enqueue(encoder.encode("Sorry, something went wrong. Please try again."));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

let anthropic: Anthropic | undefined;

/** A text delta, or undefined once the stream has no more text to give. */
async function nextText(
  events: AsyncIterator<Anthropic.MessageStreamEvent>,
): Promise<string | undefined> {
  for (;;) {
    const { value, done } = await events.next();
    if (done) return undefined;
    if (value.type === "content_block_delta" && value.delta.type === "text_delta") {
      return value.delta.text;
    }
  }
}

/**
 * Stream a reply from Claude directly. Emits the same plain-text deltas as the
 * OpenRouter path, so the widget doesn't care which provider answered.
 *
 * Returns null if Claude fails *before* producing any text, so the caller can
 * still fall back to OpenRouter. Once the first token is out we're committed:
 * the visitor is already reading a half-written answer, and restarting it on
 * another provider would be more jarring than finishing short.
 */
async function streamFromClaude(apiKey: string, turns: AgentMessage[]): Promise<Response | null> {
  anthropic ??= new Anthropic({ apiKey });

  // Anthropic takes the system prompt as its own parameter, and the first turn
  // must be from the user — the widget opens with assistant bubbles, so drop any
  // leading assistant turns rather than letting the request 400.
  const firstUser = turns.findIndex((m) => m.role === "user");
  const history = firstUser === -1 ? [] : turns.slice(firstUser);

  const upstream = anthropic.messages.stream({
    model: ANTHROPIC_MODEL,
    max_tokens: MAX_TOKENS,
    temperature: 0.4,
    system: TAEL_SYSTEM_PROMPT,
    messages: history.map((m) => ({ role: m.role, content: m.content })),
  });
  const events = upstream[Symbol.asyncIterator]();

  // Await the first token here, not inside the ReadableStream: an auth error,
  // an unknown model, or a rate limit all surface on this call, while we can
  // still hand the request to another provider.
  let first: string | undefined;
  try {
    first = await nextText(events);
  } catch (error) {
    const status = error instanceof Anthropic.APIError ? ` (HTTP ${error.status})` : "";
    console.error(`[agent] claude unavailable${status}:`, error);
    upstream.abort();
    return null;
  }
  if (first === undefined) {
    console.error("[agent] claude returned no text");
    return null;
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      controller.enqueue(encoder.encode(first));
      try {
        for (;;) {
          const text = await nextText(events);
          if (text === undefined) break;
          controller.enqueue(encoder.encode(text));
        }
      } catch (error) {
        // Mid-answer failure. The visitor already has partial text, so close
        // cleanly rather than appending an error to a half-finished sentence.
        console.error("[agent] claude stream failed mid-answer:", error);
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
