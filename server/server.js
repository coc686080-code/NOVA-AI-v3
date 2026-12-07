import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { listChats, getChat, createChat, addMessage, deleteChat, renameChat } from "./database.js";
import { generateReply } from "./ai.js";

const app = express();
const PORT = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, "../public");

app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS."));
  }
}));

app.use(express.json({ limit: "9mb" }));
app.use("/api", rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests. Please wait a minute and try again." }
}));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "NOVA AI", version: "2.0.0", time: new Date().toISOString() });
});

app.get("/api/chats", (_req, res) => res.json({ chats: listChats() }));

app.get("/api/chats/:id", (req, res) => {
  const chat = getChat(req.params.id);
  if (!chat) return res.status(404).json({ error: "Chat not found." });
  res.json({ chat });
});

app.delete("/api/chats/:id", (req, res) => {
  const deleted = deleteChat(req.params.id);
  if (!deleted) return res.status(404).json({ error: "Chat not found." });
  res.json({ ok: true });
});

app.patch("/api/chats/:id", (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  if (!title) return res.status(400).json({ error: "A title is required." });
  if (!renameChat(req.params.id, title)) return res.status(404).json({ error: "Chat not found." });
  res.json({ ok: true });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { chatId, message, provider = "hybrid", personality = "friendly", imageDataUrl } = req.body || {};
    if (typeof message !== "string" || (!message.trim() && !imageDataUrl)) {
      return res.status(400).json({ error: "Write a message or attach an image." });
    }
    if (message.length > 12000) return res.status(413).json({ error: "Message is too long (12,000 characters max)." });
    const id = typeof chatId === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(chatId) ? chatId : randomUUID();
    createChat(id, message.trim().slice(0, 80) || "Image chat");

    const previous = getChat(id)?.messages || [];
    const history = previous.slice(-20);
    const userMessage = message.trim() || "Please analyze this image.";
    const result = await generateReply({
      provider,
      personality,
      history,
      message: userMessage,
      imageDataUrl
    });

    addMessage(id, "user", userMessage + (imageDataUrl ? " [image attached]" : ""));
    addMessage(id, "assistant", result.reply);
    res.json({ chatId: id, reply: result.reply, provider: result.provider });
  } catch (error) {
    console.error("Chat error:", error);
    const status = /Unsupported image|Image must|Unknown AI provider|Write a message/.test(error.message) ? 400 : 502;
    res.status(status).json({ error: error.message || "AI request failed." });
  }
});

app.use(express.static(publicDir));
app.get("/{*splat}", (_req, res) => res.sendFile(path.join(publicDir, "index.html")));

app.listen(PORT, () => {
  console.log(`NOVA AI v2.0 running on port ${PORT}`);
});
