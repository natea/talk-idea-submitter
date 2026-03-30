import { mkdirSync } from "fs";
import { dirname, join } from "path";
import { createDb } from "./db";
import { createRateLimiter } from "./rate-limit";
import { handleGetIdeas, handleCreateIdea, handleVoteIdea } from "./api/ideas";

const publicDir = join(import.meta.dir, "../public");

function getIp(req: Request, server: Bun.Server<undefined>): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    server.requestIP(req)?.address ??
    "127.0.0.1"
  );
}

export function createServer(
  port: number = Number(process.env.PORT ?? 3000),
  dbPath: string = process.env.DB_PATH ?? "data/ideas.db"
): ReturnType<typeof Bun.serve> {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = createDb(dbPath);
  const checkRateLimit = createRateLimiter();

  return Bun.serve({
    port,
    async fetch(req, server) {
      const url = new URL(req.url);
      const { pathname } = url;
      const method = req.method;
      const ip = getIp(req, server);

      // GET /api/ideas
      if (method === "GET" && pathname === "/api/ideas") {
        return handleGetIdeas(db);
      }

      // POST /api/ideas
      if (method === "POST" && pathname === "/api/ideas") {
        if (!checkRateLimit("submit:" + ip, 5)) {
          return new Response(
            JSON.stringify({ error: "Too many requests. Please wait." }),
            { status: 429, headers: { "Content-Type": "application/json" } }
          );
        }
        return handleCreateIdea(db, req);
      }

      // POST /api/ideas/:id/vote
      const voteMatch = pathname.match(/^\/api\/ideas\/(\d+)\/vote$/);
      if (method === "POST" && voteMatch) {
        if (!checkRateLimit("vote:" + ip, 10)) {
          return new Response(
            JSON.stringify({ error: "Too many requests. Please wait." }),
            { status: 429, headers: { "Content-Type": "application/json" } }
          );
        }
        const id = parseInt(voteMatch[1], 10);
        return handleVoteIdea(db, id);
      }

      // Static files
      if (method === "GET" && pathname === "/") {
        return new Response(Bun.file(join(publicDir, "index.html")));
      }

      if (method === "GET" && pathname === "/style.css") {
        return new Response(Bun.file(join(publicDir, "style.css")));
      }

      if (method === "GET" && pathname === "/app.js") {
        return new Response(Bun.file(join(publicDir, "app.js")));
      }

      // 404 fallback
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
}

if (import.meta.main) {
  const server = createServer();
  console.log(`Listening on http://localhost:${server.port}`);
}