import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const dbPath = process.env.DATABASE_PATH || "./data/nova.sqlite";
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT 'New chat',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON messages(chat_id);
`);

export function listChats() {
  return db.prepare(`
    SELECT c.id, c.title, c.created_at AS createdAt, c.updated_at AS updatedAt,
      (SELECT content FROM messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) AS lastMessage
    FROM chats c ORDER BY c.updated_at DESC
  `).all();
}

export function getChat(id) {
  const chat = db.prepare("SELECT id, title, created_at AS createdAt, updated_at AS updatedAt FROM chats WHERE id=?").get(id);
  if (!chat) return null;
  const messages = db.prepare(
    "SELECT role, content, created_at AS createdAt FROM messages WHERE chat_id=? ORDER BY id ASC"
  ).all(id);
  return { ...chat, messages };
}

export function createChat(id, title = "New chat") {
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO chats (id,title,created_at,updated_at) VALUES (?,?,?,?)")
    .run(id, title.slice(0, 80), now, now);
}

export function addMessage(chatId, role, content) {
  const now = new Date().toISOString();
  db.prepare("INSERT INTO messages (chat_id,role,content,created_at) VALUES (?,?,?,?)")
    .run(chatId, role, content, now);
  db.prepare("UPDATE chats SET updated_at=? WHERE id=?").run(now, chatId);
}

export function deleteChat(id) {
  return db.prepare("DELETE FROM chats WHERE id=?").run(id).changes > 0;
}

export function renameChat(id, title) {
  const now = new Date().toISOString();
  return db.prepare("UPDATE chats SET title=?, updated_at=? WHERE id=?")
    .run(title.slice(0, 80), now, id).changes > 0;
}
