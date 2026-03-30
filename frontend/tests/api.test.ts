import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { createServer } from "../src/server";
import type { Idea } from "../src/db";

type ApiError = { error: string };

describe("Talk Idea Submitter API", () => {
  let server: ReturnType<typeof Bun.serve>;
  let base: string;

  beforeAll(() => {
    server = createServer(0, ":memory:");
    base = `http://localhost:${server.port}`;
  });

  afterAll(() => server.stop());

  // ── GET /api/ideas ────────────────────────────────────────────────────────

  describe("GET /api/ideas", () => {
    it("returns 200 with empty array when DB is empty", async () => {
      const res = await fetch(`${base}/api/ideas`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as Idea[];
      expect(body).toEqual([]);
    });
  });

  // ── POST /api/ideas ───────────────────────────────────────────────────────

  describe("POST /api/ideas", () => {
    it("returns 201 with full idea object for valid input with all fields", async () => {
      const res = await fetch(`${base}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "How to build AI agents with Claude",
          requesterName: "Nate",
          nominatedSpeaker: "Bobby",
        }),
      });
      expect(res.status).toBe(201);
      const idea = (await res.json()) as Idea;
      expect(typeof idea.id).toBe("number");
      expect(idea.description).toBe("How to build AI agents with Claude");
      expect(idea.requesterName).toBe("Nate");
      expect(idea.nominatedSpeaker).toBe("Bobby");
      expect(idea.votes).toBe(0);
      expect(typeof idea.createdAt).toBe("string");
      expect(idea.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it("returns 201 with nominatedSpeaker null when optional field omitted", async () => {
      const res = await fetch(`${base}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "Fine-tuning open source LLMs",
          requesterName: "Alice",
        }),
      });
      expect(res.status).toBe(201);
      const idea = (await res.json()) as Idea;
      expect(idea.nominatedSpeaker).toBeNull();
      expect(idea.votes).toBe(0);
    });

    it("returns 400 when description is empty string", async () => {
      const res = await fetch(`${base}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "", requesterName: "Bob" }),
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as ApiError;
      expect(typeof body.error).toBe("string");
    });

    it("returns 400 when requesterName is missing", async () => {
      const res = await fetch(`${base}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "AI in healthcare" }),
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as ApiError;
      expect(typeof body.error).toBe("string");
    });

    it("returns 400 when description exceeds 500 characters", async () => {
      const res = await fetch(`${base}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "x".repeat(501),
          requesterName: "Bob",
        }),
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as ApiError;
      expect(typeof body.error).toBe("string");
    });

    it("after creation, idea appears in GET /api/ideas", async () => {
      // Create a fresh server so this test is isolated from earlier inserts
      const s = createServer(0, ":memory:");
      const b = `http://localhost:${s.port}`;

      await fetch(`${b}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "RAG pipelines at scale",
          requesterName: "Carol",
        }),
      });

      const res = await fetch(`${b}/api/ideas`);
      const ideas = (await res.json()) as Idea[];
      expect(ideas.length).toBe(1);
      expect(ideas[0].description).toBe("RAG pipelines at scale");

      s.stop();
    });
  });

  // ── Sort order ────────────────────────────────────────────────────────────

  describe("GET /api/ideas — sort order", () => {
    it("ideas sorted by votes DESC, then createdAt DESC as tiebreaker", async () => {
      const s = createServer(0, ":memory:");
      const b = `http://localhost:${s.port}`;

      // Create idea A with fewer votes
      const r1 = await fetch(`${b}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "Idea A — low votes", requesterName: "A" }),
      });
      const ideaA = (await r1.json()) as Idea;

      // Create idea B with more votes
      const r2 = await fetch(`${b}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "Idea B — high votes", requesterName: "B" }),
      });
      const ideaB = (await r2.json()) as Idea;

      // Vote on B more times
      await fetch(`${b}/api/ideas/${ideaB.id}/vote`, { method: "POST" });
      await fetch(`${b}/api/ideas/${ideaB.id}/vote`, { method: "POST" });
      await fetch(`${b}/api/ideas/${ideaA.id}/vote`, { method: "POST" });

      const res = await fetch(`${b}/api/ideas`);
      const ideas = (await res.json()) as Idea[];

      expect(ideas[0].id).toBe(ideaB.id); // B has 2 votes → first
      expect(ideas[1].id).toBe(ideaA.id); // A has 1 vote → second

      s.stop();
    });

    it("tiebreaker: equal votes → newer createdAt first", async () => {
      const s = createServer(0, ":memory:");
      const b = `http://localhost:${s.port}`;

      const r1 = await fetch(`${b}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "Older idea", requesterName: "A" }),
      });
      const older = (await r1.json()) as Idea;

      // Small delay so createdAt differs
      await new Promise((r) => setTimeout(r, 5));

      const r2 = await fetch(`${b}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "Newer idea", requesterName: "B" }),
      });
      const newer = (await r2.json()) as Idea;

      // Both have 0 votes — newer should appear first
      const res = await fetch(`${b}/api/ideas`);
      const ideas = (await res.json()) as Idea[];

      expect(ideas[0].id).toBe(newer.id);
      expect(ideas[1].id).toBe(older.id);

      s.stop();
    });
  });

  // ── POST /api/ideas/:id/vote ──────────────────────────────────────────────

  describe("POST /api/ideas/:id/vote", () => {
    it("returns 200 with updated idea; vote count incremented by 1", async () => {
      const s = createServer(0, ":memory:");
      const b = `http://localhost:${s.port}`;

      const createRes = await fetch(`${b}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "Vector databases explained",
          requesterName: "Dave",
        }),
      });
      const created = (await createRes.json()) as Idea;
      expect(created.votes).toBe(0);

      const voteRes = await fetch(`${b}/api/ideas/${created.id}/vote`, {
        method: "POST",
      });
      expect(voteRes.status).toBe(200);
      const voted = (await voteRes.json()) as Idea;
      expect(voted.id).toBe(created.id);
      expect(voted.votes).toBe(1);

      s.stop();
    });

    it("returns 404 for non-existent idea ID", async () => {
      const res = await fetch(`${base}/api/ideas/99999/vote`, {
        method: "POST",
      });
      expect(res.status).toBe(404);
      const body = (await res.json()) as ApiError;
      expect(typeof body.error).toBe("string");
    });
  });

  // ── End-to-end ────────────────────────────────────────────────────────────

  describe("End-to-end", () => {
    it("submit idea → verify in list → vote → verify count updated", async () => {
      const s = createServer(0, ":memory:");
      const b = `http://localhost:${s.port}`;

      // 1. Submit
      const submitRes = await fetch(`${b}/api/ideas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "LLM observability and tracing",
          requesterName: "Eve",
          nominatedSpeaker: "Frank",
        }),
      });
      expect(submitRes.status).toBe(201);
      const newIdea = (await submitRes.json()) as Idea;

      // 2. Verify in list
      const listRes = await fetch(`${b}/api/ideas`);
      const ideas = (await listRes.json()) as Idea[];
      expect(ideas.length).toBe(1);
      expect(ideas[0].id).toBe(newIdea.id);
      expect(ideas[0].votes).toBe(0);

      // 3. Vote
      const voteRes = await fetch(`${b}/api/ideas/${newIdea.id}/vote`, {
        method: "POST",
      });
      expect(voteRes.status).toBe(200);
      const afterVote = (await voteRes.json()) as Idea;
      expect(afterVote.votes).toBe(1);

      // 4. Verify count in list
      const listRes2 = await fetch(`${b}/api/ideas`);
      const ideas2 = (await listRes2.json()) as Idea[];
      expect(ideas2[0].votes).toBe(1);

      s.stop();
    });
  });
});