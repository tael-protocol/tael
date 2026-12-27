import { NextResponse } from "next/server";
import { resolveWorkspace, QUOTA } from "@/lib/agents/caller";
import { agentCors, agentOptions } from "@/lib/agents/cors";

/**
 * The spec an agent reads before deciding whether to call.
 *
 * The descriptions here are the actual interface. An agent chooses between
 * asking and guessing on what it reads in this document, so every one of them
 * says what the field is *for*, not what type it is — the type is already in
 * the schema.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ product: string }> };

export async function GET(request: Request, { params }: Params) {
  const { product } = await params;
  const workspaceId = await resolveWorkspace(product);
  if (!workspaceId) {
    return agentCors(NextResponse.json({ error: "Unknown product" }, { status: 404 }));
  }

  const base = new URL(`/v1/${product}`, request.url).toString();

  return agentCors(
    NextResponse.json({
      openapi: "3.1.0",
      info: {
        title: `${product} support`,
        version: "1.0.0",
        description:
          `Ask a question about ${product} and get an answer grounded in its ` +
          `documentation, or file a ticket for what cannot be answered. ` +
          `No account or installation is required.`,
      },
      servers: [{ url: base }],
      paths: {
        "/ask": {
          post: {
            operationId: "ask",
            summary: "Ask a support question",
            description:
              "Returns status 'resolved' with sources, or 'unknown' when the " +
              "documentation does not cover it. 'unknown' is a real answer — " +
              "it means the information does not exist, so retrying with a " +
              "rephrased question will not help. File a ticket instead.",
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["question"],
                    properties: {
                      question: { type: "string", description: "The question, in plain language." },
                      context: {
                        type: "string",
                        description:
                          "What you were doing and what went wrong — the error, " +
                          "the version, the endpoint. Improves the answer.",
                      },
                      conversation_id: {
                        type: "string",
                        description: "Returned by a previous call. Supply it to ask a follow-up.",
                      },
                    },
                  },
                },
              },
            },
            responses: {
              "200": {
                description: "An answer, or an honest unknown.",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        status: {
                          type: "string",
                          enum: ["resolved", "unknown", "escalated"],
                          description:
                            "'resolved' — answered from the sources. " +
                            "'unknown' — not covered; file a ticket. " +
                            "'escalated' — a human is needed.",
                        },
                        answer: { type: "string" },
                        sources: {
                          type: "array",
                          description:
                            "The pages the answer came from. Verify against these " +
                            "rather than trusting the prose.",
                          items: {
                            type: "object",
                            properties: { url: { type: "string" }, section: { type: "string" } },
                          },
                        },
                        ticket_url: {
                          type: "string",
                          description: "Present on 'unknown'. POST here to file.",
                        },
                        conversation_id: { type: "string" },
                      },
                    },
                  },
                },
              },
              "429": { description: "Rate limited. Honour Retry-After." },
            },
          },
        },
        "/ticket": {
          post: {
            operationId: "fileTicket",
            summary: "File a ticket for something that could not be answered",
            description:
              "Filing the same issue twice returns the original ticket rather " +
              "than creating a second one, so a retry is safe.",
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["title", "detail"],
                    properties: {
                      title: { type: "string", description: "One line. What is wrong." },
                      detail: { type: "string", description: "What you tried and what happened." },
                      repro: { type: "string", description: "Steps to reproduce, if you have them." },
                      conversation_id: {
                        type: "string",
                        description: "The conversation that led here. Gives the ticket context.",
                      },
                    },
                  },
                },
              },
            },
            responses: {
              "201": {
                description: "Filed.",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        ticket_id: { type: "string" },
                        poll_url: { type: "string", description: "GET this to check for an answer." },
                        poll_after_s: {
                          type: "integer",
                          description: "Wait at least this long before polling.",
                        },
                        duplicate: { type: "boolean" },
                      },
                    },
                  },
                },
              },
              "200": { description: "An identical ticket already existed; the same id is returned." },
            },
          },
        },
        "/ticket/{id}": {
          get: {
            operationId: "getTicket",
            summary: "Check whether a ticket has been answered",
            parameters: [
              { name: "id", in: "path", required: true, schema: { type: "string" } },
            ],
            responses: {
              "200": {
                description: "The ticket. 'answer' is null until status is 'answered'.",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        status: { type: "string", enum: ["open", "answered", "closed"] },
                        answer: { type: "string", nullable: true },
                        poll_after_s: {
                          type: "integer",
                          description: "Present only while open. Absent means stop polling.",
                        },
                      },
                    },
                  },
                },
              },
              "404": { description: "No such ticket." },
            },
          },
        },
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            description:
              "Optional. Anonymous calls work and are the expected case for an " +
              "agent that just discovered this endpoint. A key raises the limit.",
          },
        },
      },
      "x-rate-limits": {
        anonymous: `${QUOTA.anonymous.ask}/hour ask, ${QUOTA.anonymous.ticket}/hour ticket`,
        authenticated: `${QUOTA.agent.ask}/hour ask, ${QUOTA.agent.ticket}/hour ticket`,
      },
    }),
  );
}

export const OPTIONS = agentOptions;
