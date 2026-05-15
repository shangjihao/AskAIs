const AI_KEYS = ["chatgpt", "claude", "grok"];

const AI_LABEL = {
  chatgpt: "ChatGPT",
  claude: "Claude",
  grok: "Grok"
};

const $ = (sel) => document.querySelector(sel);
const questionEl = $("#question");
const sendBtn = $("#sendBtn");
const statusEl = $("#status");
const selectAllBtn = $("#selectAll");
const autoSubmitEl = $("#autoSubmit");

function detectAi(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const h = u.hostname;
    if (h === "chatgpt.com" || h.endsWith(".chatgpt.com") || h === "chat.openai.com") {
      return "chatgpt";
    }
    if (h === "claude.ai" || h.endsWith(".claude.ai")) return "claude";
    if (h === "grok.com" || h.endsWith(".grok.com")) return "grok";
    if ((h === "x.com" || h === "twitter.com") && u.pathname.startsWith("/i/grok")) {
      return "grok";
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function init() {
  // Restore draft + last target selection. Popups are destroyed when they
  // lose focus, so persisting the draft is the only way to survive the user
  // briefly clicking away. The draft is cleared on successful send.
  const { draftQuestion, lastTargets } = await chrome.storage.local.get([
    "draftQuestion",
    "lastTargets"
  ]);
  if (typeof draftQuestion === "string" && draftQuestion.length > 0) {
    questionEl.value = draftQuestion;
  }
  if (Array.isArray(lastTargets)) {
    document.querySelectorAll(".target input[data-ai]").forEach((cb) => {
      cb.checked = lastTargets.includes(cb.dataset.ai);
    });
  }

  // Detect current tab's AI
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const current = detectAi(tab?.url);
  $("#currentTabValue").textContent = current ? AI_LABEL[current] : "其他网页";

  // Find all open AI tabs across all windows
  const allTabs = await chrome.tabs.query({});
  const openAis = new Set();
  for (const t of allTabs) {
    const a = detectAi(t.url);
    if (a) openAis.add(a);
  }

  for (const ai of AI_KEYS) {
    const hint = document.querySelector(`.hint[data-hint="${ai}"]`);
    if (!hint) continue;
    if (ai === current) hint.className = "hint current";
    else if (openAis.has(ai)) hint.className = "hint open";
  }
}

selectAllBtn.addEventListener("click", () => {
  const boxes = document.querySelectorAll(".target input[data-ai]");
  const allChecked = Array.from(boxes).every((b) => b.checked);
  boxes.forEach((b) => (b.checked = !allChecked));
  selectAllBtn.textContent = allChecked ? "全选" : "全不选";
});

questionEl.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    send();
  }
});

let draftTimer = null;
questionEl.addEventListener("input", () => {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    chrome.storage.local.set({ draftQuestion: questionEl.value });
  }, 150);
});

sendBtn.addEventListener("click", send);

async function send() {
  const question = questionEl.value.trim();
  if (!question) {
    setStatus("请输入问题。", "error");
    questionEl.focus();
    return;
  }

  const targets = Array.from(
    document.querySelectorAll(".target input[data-ai]:checked")
  ).map((cb) => cb.dataset.ai);

  if (targets.length === 0) {
    setStatus("至少选择一个 AI。", "error");
    return;
  }

  await chrome.storage.local.set({ lastTargets: targets });

  sendBtn.disabled = true;
  setStatus(`正在发送到 ${targets.map((t) => AI_LABEL[t]).join("、")}…`);

  try {
    const res = await chrome.runtime.sendMessage({
      type: "ASK_AIS",
      payload: {
        question,
        targets,
        autoSubmit: autoSubmitEl.checked
      }
    });
    if (res?.ok) {
      const okList = res.results.filter((r) => r.ok).map((r) => AI_LABEL[r.ai]);
      const failList = res.results.filter((r) => !r.ok);
      if (failList.length === 0) {
        questionEl.value = "";
        await chrome.storage.local.remove("draftQuestion");
        questionEl.focus();
        setStatus(`已发送到 ${okList.join("、")}。`, "success");
      } else {
        const failMsg = failList
          .map((r) => `${AI_LABEL[r.ai]}: ${r.error}`)
          .join("；");
        setStatus(
          `部分成功（${okList.join("、") || "无"}）。失败：${failMsg}`,
          "error"
        );
      }
    } else {
      setStatus(res?.error || "发送失败。", "error");
    }
  } catch (err) {
    setStatus(err?.message || String(err), "error");
  } finally {
    sendBtn.disabled = false;
  }
}

function setStatus(text, kind = "") {
  statusEl.textContent = text;
  statusEl.className = `status ${kind}`;
}

init();
