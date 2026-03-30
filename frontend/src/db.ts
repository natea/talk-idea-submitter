import { Database } from "bun:sqlite";

export interface Idea {
  id: number;
  description: string;
  requesterName: string;
  nominatedSpeaker: string | null;
  votes: number;
  createdAt: string; // ISO 8601 UTC
}

export function createDb(path: string): Database {
  const db = new Database(path);
  db.run(`
    CREATE TABLE IF NOT EXISTS ideas (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      description      TEXT    NOT NULL,
      requesterName    TEXT    NOT NULL,
      nominatedSpeaker TEXT,
      votes            INTEGER NOT NULL DEFAULT 0,
      createdAt        TEXT    NOT NULL
    )
  `);
  return db;
}

export function getAllIdeas(db: Database): Idea[] {
  return db
    .query<Idea, []>(
      "SELECT id, description, requesterName, nominatedSpeaker, votes, createdAt FROM ideas ORDER BY votes DESC, createdAt DESC"
    )
    .all();
}

export function createIdea(
  db: Database,
  data: {
    description: string;
    requesterName: string;
    nominatedSpeaker?: string | null;
  }
): Idea {
  const createdAt = new Date().toISOString();
  const nominatedSpeaker = data.nominatedSpeaker ?? null;

  const result = db
    .query<{ id: number }, [string, string, string | null, string]>(
      "INSERT INTO ideas (description, requesterName, nominatedSpeaker, votes, createdAt) VALUES (?, ?, ?, 0, ?) RETURNING id"
    )
    .get(data.description, data.requesterName, nominatedSpeaker, createdAt);

  return {
    id: result!.id,
    description: data.description,
    requesterName: data.requesterName,
    nominatedSpeaker,
    votes: 0,
    createdAt,
  };
}

export function incrementVote(db: Database, id: number): Idea | null {
  const result = db
    .query<Idea, [number]>(
      "UPDATE ideas SET votes = votes + 1 WHERE id = ? RETURNING id, description, requesterName, nominatedSpeaker, votes, createdAt"
    )
    .get(id);

  return result ?? null;
}
