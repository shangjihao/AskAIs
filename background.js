// Service worker: receives ASK_AIS from popup, finds an existing tab for each
// requested AI (or opens one if none), navigates to a fresh chat if the tab is
// in an ongoing conversation, then injects the matching content script.

const AI_CONFIG = {
  chatgpt: {
    label: "ChatGPT",
    newChatUrl: "https://chatgpt.com/",
    matchHost: (h) =>
      h === "chatgpt.com" || h === "chat.openai.com" || h.endsWith(".chatgpt.com"),
    // A "fresh" chat is the root or /?... — anything with /c/<id> is an
    // existing conversation.
    isFreshChat: (u) => u.pathname === "/" || u.pathname === ""
  },
  claude: {
    label: "Claude",
    newChatUrl: "https://claude.ai/new",
    matchHost: (h) => h === "claude.ai" || h.endsWith(".claude.ai"),
    // /new is the empty composer; /chat/<id> means an ongoing conversation.
    isFreshChat: (u) => u.pathname === "/new" || u.pathname === "/"
  },
  grok: {
    label: "Grok",
    newChatUrl: "https://grok.com/",
    matchHost: (h, path) => {
      if (h === "grok.com" || h.endsWith(".grok.com")) return true;
      if ((h === "x.com" || h === "twitter.com") && path?.startsWith("/i/grok"))
        return true;
      return false;
    },
    // grok.com/ is fresh; grok.com/chat/<id> or grok.com/c/<id> means ongoing.
    isFreshChat: (u) => {
      if (u.hostname === "grok.com" || u.hostname.endsWith(".grok.com")) {
        return u.pathname === "/" || u.pathname === "";
      }
      // x.com/i/grok with no further path treated as fresh
      return u.pathname === "/i/grok" || u.pathname === "/i/grok/";
    }
  }
};

const CONTENT_SCRIPTS = {
  chatgpt: "content-chatgpt.js",
  claude: "content-claude.js",
  grok: "content-grok.js"
};

function detectAi(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    for (const [key, cfg] of Object.entries(AI_CONFIG)) {
      if (cfg.matchHost(u.hostname, u.pathname)) return key;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function isFreshChat(aiKey, url) {
  try {
    return AI_CONFIG[aiKey].isFreshChat(new URL(url));
  } catch {
    return false;
  }
}

async function findTabForAi(aiKey) {
  const tabs = await chrome.tabs.query({});
  return tabs.find((t) => detectAi(t.url) === aiKey) || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForTabComplete(tabId, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw new Error("标签页已关闭");
    if (tab.status === "complete") return tab;
    await sleep(150);
  }
  throw new Error("标签页加载超时");
}

async function navigateAndWait(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  // tabs.update returns before the navigation starts; poll until the URL
  // actually reflects the new destination, then wait for full load.
  const start = Date.now();
  while (Date.now() - start < 5000) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (t && t.url && t.url.startsWith(url.split("?")[0])) break;
    await sleep(100);
  }
  await waitForTabComplete(tabId);
}

async function injectAndAsk(tabId, aiKey, question, autoSubmit) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: [CONTENT_SCRIPTS[aiKey]]
  });

  let lastErr = null;
  for (let attempt = 0; attempt < 25; attempt++) {
    try {
      const [res] = await chrome.scripting.executeScript({
        target: { tabId },
        func: (q, submit) => window.__ASK_AIS__?.(q, submit),
        args: [question, autoSubmit]
      });
      if (res?.result?.ok) return res.result;
      lastErr = res?.result?.error || "输入框未就绪";
    } catch (e) {
      lastErr = e?.message || String(e);
    }
    await sleep(300);
  }
  throw new Error(lastErr || "无法注入问题");
}

async function prepareTab(aiKey) {
  const cfg = AI_CONFIG[aiKey];
  const existing = await findTabForAi(aiKey);

  if (!existing) {
    const tab = await chrome.tabs.create({ url: cfg.newChatUrl, active: true });
    await waitForTabComplete(tab.id);
    return tab;
  }

  // Reuse the existing tab. If it's mid-conversation, navigate to the
  // fresh-chat URL so the question starts a new thread.
  if (!isFreshChat(aiKey, existing.url)) {
    await navigateAndWait(existing.id, cfg.newChatUrl);
  } else {
    await waitForTabComplete(existing.id);
  }
  return existing;
}

async function dispatch({ question, targets, autoSubmit }) {
  const results = await Promise.all(
    targets.map(async (ai) => {
      try {
        const tab = await prepareTab(ai);
        const res = await injectAndAsk(tab.id, ai, question, autoSubmit);
        return { ai, ok: true, tabId: tab.id, ...res };
      } catch (e) {
        return { ai, ok: false, error: e?.message || String(e) };
      }
    })
  );
  return { ok: true, results };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "ASK_AIS") {
    dispatch(msg.payload)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: e?.message || String(e) }));
    return true;
  }
  return false;
});
