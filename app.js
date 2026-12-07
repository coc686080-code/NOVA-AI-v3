const $ = (id) => document.getElementById(id);
const state = { chatId: null, imageDataUrl: null, chats: [], busy: false };
const saved = JSON.parse(localStorage.getItem("nova_preferences") || "{}");

function prefs() {
  return {
    personality: $("personality").value,
    voice: $("voiceChoice").value,
    accent: $("accent").value
  };
}
function savePrefs() { localStorage.setItem("nova_preferences", JSON.stringify(prefs())); }
function applyPrefs() {
  $("personality").value = saved.personality || "friendly";
  $("voiceChoice").value = saved.voice || "female";
  $("accent").value = saved.accent || "#9b7aff";
  document.documentElement.style.setProperty("--accent", $("accent").value);
}
function setBusy(value) {
  state.busy = value;
  $("sendBtn").disabled = value;
  $("sendBtn").textContent = value ? "…" : "➤";
}
function escapeHTML(value) {
  return value.replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}
function renderMessage(role, text, provider = "") {
  $("welcome").hidden = true;
  const row = document.createElement("div");
  row.className = `message ${role === "user" ? "user" : "assistant"}`;
  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "You" : "✦";
  const body = document.createElement("div");
  body.className = "message-body";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;
  body.appendChild(bubble);
  if (role === "assistant") {
    const tools = document.createElement("div");
    tools.className = "message-tools";
    const copy = document.createElement("button");
    copy.textContent = "Copy";
    copy.onclick = () => navigator.clipboard?.writeText(text);
    const listen = document.createElement("button");
    listen.textContent = "🔊 Listen";
    listen.onclick = () => speak(text);
    const engine = document.createElement("span");
    engine.textContent = provider ? `· ${provider}` : "";
    engine.style.cssText = "font-size:10px;color:var(--muted);align-self:center";
    tools.append(copy, listen, engine);
    body.appendChild(tools);
  }
  row.append(avatar, body);
  $("messages").appendChild(row);
  $("chatArea").scrollTop = $("chatArea").scrollHeight;
  return row;
}
function showTyping() {
  const row = document.createElement("div");
  row.className = "message assistant";
  row.id = "typing";
  row.innerHTML = '<div class="avatar">✦</div><div class="bubble typing">NOVA ভাবছে…</div>';
  $("messages").appendChild(row);
  $("chatArea").scrollTop = $("chatArea").scrollHeight;
}
async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
async function loadHistory() {
  try {
    const data = await api("/api/chats");
    state.chats = data.chats || [];
    const holder = $("history");
    holder.innerHTML = "";
    if (!state.chats.length) {
      holder.innerHTML = '<div class="empty-history">এখনো কোনো চ্যাট নেই</div>';
      return;
    }
    state.chats.forEach(chat => {
      const button = document.createElement("button");
      button.className = "history-item" + (chat.id === state.chatId ? " active" : "");
      button.textContent = chat.title || chat.lastMessage || "New chat";
      button.title = "Open chat";
      button.onclick = () => openChat(chat.id);
      holder.appendChild(button);
    });
  } catch (error) {
    $("history").innerHTML = '<div class="empty-history">History load করা যায়নি</div>';
  }
}
async function openChat(id) {
  try {
    const data = await api(`/api/chats/${encodeURIComponent(id)}`);
    state.chatId = id;
    $("messages").innerHTML = "";
    $("welcome").hidden = true;
    (data.chat.messages || []).forEach(m => renderMessage(m.role, m.content));
    await loadHistory();
    $("sidebar").classList.remove("open");
  } catch (error) { alert(error.message); }
}
function newChat() {
  state.chatId = null;
  $("messages").innerHTML = "";
  $("welcome").hidden = false;
  loadHistory();
}
async function sendMessage() {
  if (state.busy) return;
  const message = $("prompt").value.trim();
  if (!message && !state.imageDataUrl) return;
  $("prompt").value = "";
  $("prompt").style.height = "auto";
  renderMessage("user", message || "ছবিটি বিশ্লেষণ করো।");
  showTyping();
  setBusy(true);
  try {
    const result = await api("/api/chat", {
      method: "POST",
      body: JSON.stringify({
        chatId: state.chatId,
        message,
        provider: $("provider").value,
        personality: $("personality").value,
        imageDataUrl: state.imageDataUrl
      })
    });
    state.chatId = result.chatId;
    $("typing")?.remove();
    renderMessage("assistant", result.reply, result.provider);
    clearImage();
    await loadHistory();
  } catch (error) {
    $("typing")?.remove();
    renderMessage("assistant", `দুঃখিত, অনুরোধটি সম্পন্ন হয়নি।\n${error.message}`);
  } finally { setBusy(false); }
}
function clearImage() {
  state.imageDataUrl = null;
  $("imagePreview").innerHTML = "";
  $("imageInput").value = "";
}
$("sendBtn").addEventListener("click", sendMessage);
$("prompt").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
$("prompt").addEventListener("input", () => {
  $("prompt").style.height = "auto";
  $("prompt").style.height = Math.min($("prompt").scrollHeight, 130) + "px";
});
$("newChatBtn").onclick = newChat;
$("settingsBtn").onclick = () => $("settingsDialog").showModal();
$("menuBtn").onclick = () => $("sidebar").classList.toggle("open");
$("themeBtn").onclick = () => {
  document.body.classList.toggle("light");
  localStorage.setItem("nova_theme", document.body.classList.contains("light") ? "light" : "dark");
};
document.querySelectorAll(".suggestion").forEach(button => {
  button.onclick = () => { $("prompt").value = button.dataset.prompt; sendMessage(); };
});
$("attachBtn").onclick = () => $("imageInput").click();
$("imageInput").onchange = event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 6 * 1024 * 1024) { alert("ছবির সাইজ ৬ MB-এর কম হতে হবে।"); return; }
  if (!file.type.startsWith("image/")) { alert("শুধু ছবি আপলোড করা যাবে।"); return; }
  const reader = new FileReader();
  reader.onload = () => {
    state.imageDataUrl = reader.result;
    $("imagePreview").innerHTML = `<img alt="Selected image" src="${reader.result}"><button class="remove-image" id="removeImage">Remove</button>`;
    $("removeImage").onclick = clearImage;
  };
  reader.readAsDataURL(file);
};
function speak(text) {
  if (!("speechSynthesis" in window)) { alert("এই ব্রাউজারে text-to-speech নেই।"); return; }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = /[\u0980-\u09FF]/.test(text) ? "bn-BD" : "en-US";
  const voiceType = $("voiceChoice").value;
  const voices = speechSynthesis.getVoices();
  if (voiceType !== "default") {
    const match = voices.find(v => voiceType === "female"
      ? /female|samantha|zira|google.*বাংলা/i.test(v.name)
      : /male|david|alex/i.test(v.name));
    if (match) utterance.voice = match;
  }
  speechSynthesis.speak(utterance);
}
$("micBtn").onclick = () => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { alert("এই ব্রাউজারে voice input সমর্থিত নয়।"); return; }
  const recognition = new Recognition();
  recognition.lang = "bn-BD";
  recognition.onresult = e => { $("prompt").value = e.results[0][0].transcript; };
  recognition.onerror = () => alert("Voice input কাজ করেনি। Microphone permission পরীক্ষা করো।");
  recognition.start();
};
$("testVoice").onclick = () => speak("হ্যালো! আমি NOVA AI। তোমাকে কীভাবে সাহায্য করতে পারি?");
$("personality").onchange = savePrefs;
$("voiceChoice").onchange = savePrefs;
$("accent").onchange = () => {
  document.documentElement.style.setProperty("--accent", $("accent").value);
  savePrefs();
};
$("clearHistory").onclick = async () => {
  if (!confirm("সার্ভারে থাকা সব চ্যাট মুছে ফেলতে চাও?")) return;
  try {
    for (const chat of state.chats) await api(`/api/chats/${encodeURIComponent(chat.id)}`, { method: "DELETE" });
    newChat();
    $("settingsDialog").close();
  } catch (error) { alert(error.message); }
};
const theme = localStorage.getItem("nova_theme");
if (theme === "light") document.body.classList.add("light");
applyPrefs();
loadHistory();
