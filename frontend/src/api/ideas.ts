import type { Database } from "bun:sqlite";
import { getAllIdeas, createIdea, incrementVote } from "../db";

export function handleGetIdeas(db: Database): Response {
  const ideas = getAllIdeas(db);
  return new Response(JSON.stringify(ideas), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function handleCreateIdea(
  db: Database,
  req: Request
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const description =
    typeof body.description === "string" ? body.description.trim() : "";
  const requesterName =
    typeof body.requesterName === "string" ? body.requesterName.trim() : "";
  const nominatedSpeakerRaw = body.nominatedSpeaker;
  const nominatedSpeaker =
    typeof nominatedSpeakerRaw === "string"
      ? nominatedSpeakerRaw.trim() || null
      : null;

  if (!description) {
    return new Response(
      JSON.stringify({ error: "description is required and cannot be empty" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  if (description.length > 500) {
    return new Response(
      JSON.stringify({ error: "description must be 500 characters or fewer" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  if (!requesterName) {
    return new Response(
      JSON.stringify({
        error: "requesterName is required and cannot be empty",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  if (requesterName.length > 100) {
    return new Response(
      JSON.stringify({ error: "requesterName must be 100 characters or fewer" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  if (nominatedSpeaker !== null && nominatedSpeaker.length > 100) {
    return new Response(
      JSON.stringify({
        error: "nominatedSpeaker must be 100 characters or fewer",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const idea = createIdea(db, { description, requesterName, nominatedSpeaker });
  return new Response(JSON.stringify(idea), {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
}

export function handleVoteIdea(db: Database, id: number): Response {
  const idea = incrementVote(db, id);
  if (!idea) {
    return new Response(JSON.stringify({ error: "Idea not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify(idea), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}