import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";

const systemPrompt = (personality = "friendly") => {
  const styles = {
    friendly: "Be warm, helpful, clear, and friendly.",
    romantic: "Be affectionate, sweet, playful, and respectful. Do not claim to be a real human or encourage emotional dependency.",
    professional: "Be concise, accurate, and professional.",
    funny: "Use light, appropriate humor while remaining useful.",
    teacher: "Teach step by step, explain concepts simply, and check understanding when useful."
  };
  return `You are NOVA AI, a helpful multilingual assistant. Reply in the language used by the user unless asked otherwise. Be honest about uncertainty and never invent live news or current facts. If current information is unavailable, say so. Follow safety rules. ${styles[personality] || styles.friendly}`;
};

function imageFromDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("Unsupported image. Use PNG, JPEG, WEBP, or GIF.");
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length > 6 * 1024 * 1024) throw new Error("Image must be 6 MB or smaller.");
  return { mimeType: match[1], data: buffer.toString("base64"), dataUrl };
}

async function askGemini({ history, message, image, personality }) {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured.");
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const contents = history.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));
  const parts = [{ text: message }];
  if (image) parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
  contents.push({ role: "user", parts });

  const result = await client.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    contents,
    config: {
      systemInstruction: systemPrompt(personality),
      maxOutputTokens: 4096,
      temperature: 0.7
    }
  });
  const text = result.text?.trim();
  if (!text) throw new Error("Gemini returned an empty response.");
  return text;
}

async function askOpenAI({ history, message, image, personality }) {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not configured.");
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const input = history.map(m => ({
    role: m.role,
    content: [{ type: "input_text", text: m.content }]
  }));
  const currentContent = [{ type: "input_text", text: message }];
  if (image) currentContent.push({ type: "input_image", image_url: image.dataUrl, detail: "auto" });
  input.push({ role: "user", content: currentContent });

  const response = await client.responses.create({
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    instructions: systemPrompt(personality),
    input,
    max_output_tokens: 4096
  });
  const text = response.output_text?.trim();
  if (!text) throw new Error("OpenAI returned an empty response.");
  return text;
}

export async function generateReply({ provider = "hybrid", history = [], message, imageDataUrl, personality }) {
  const image = imageDataUrl ? imageFromDataUrl(imageDataUrl) : null;
  const args = { history, message, image, personality };
  const selected = provider.toLowerCase();

  if (selected === "gemini") {
    return { reply: await askGemini(args), provider: "gemini" };
  }
  if (selected === "openai") {
    return { reply: await askOpenAI(args), provider: "openai" };
  }
  if (selected !== "hybrid") throw new Error("Unknown AI provider.");

  const errors = [];
  if (process.env.GEMINI_API_KEY) {
    try { return { reply: await askGemini(args), provider: "gemini" }; }
    catch (e) { errors.push(`Gemini: ${e.message}`); }
  } else errors.push("Gemini key is missing.");

  if (process.env.OPENAI_API_KEY) {
    try { return { reply: await askOpenAI(args), provider: "openai" }; }
    catch (e) { errors.push(`OpenAI: ${e.message}`); }
  } else errors.push("OpenAI key is missing.");

  throw new Error(`No AI provider could answer. ${errors.join(" | ")}`);
}
