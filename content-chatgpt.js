// ChatGPT input is a ProseMirror contenteditable div (#prompt-textarea).
// Strategy: focus, insert text via execCommand or paragraph nodes, then click
// the submit button identified by its data-testid.

(() => {
  if (window.__ASK_AIS__) return;

  function findInput() {
    return (
      document.querySelector("#prompt-textarea") ||
      document.querySelector('div[contenteditable="true"].ProseMirror') ||
      document.querySelector('textarea[data-id="root"]') ||
      document.querySelector("textarea")
    );
  }

  function findSubmitBtn() {
    return (
      document.querySelector('button[data-testid="send-button"]') ||
      document.querySelector('button[aria-label*="Send" i]') ||
      document.querySelector('button[aria-label*="发送"]') ||
      document.querySelector('form button[type="submit"]')
    );
  }

  function setProseMirrorText(el, text) {
    el.focus();
    // Clear existing content.
    el.innerHTML = "";
    const lines = text.split("\n");
    const frag = document.createDocumentFragment();
    for (const line of lines) {
      const p = document.createElement("p");
      p.textContent = line || "";
      // ProseMirror needs a BR placeholder for empty paragraphs.
      if (!line) p.appendChild(document.createElement("br"));
      frag.appendChild(p);
    }
    el.appendChild(frag);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
  }

  function setTextarea(el, text) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value"
    ).set;
    setter.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function clickWhenEnabled(getBtn, timeoutMs = 4000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const btn = getBtn();
      if (btn && !btn.disabled && btn.getAttribute("aria-disabled") !== "true") {
        btn.click();
        return true;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }

  window.__ASK_AIS__ = async (question, autoSubmit) => {
    const input = findInput();
    if (!input) return { ok: false, error: "未找到 ChatGPT 输入框" };

    if (input.tagName === "TEXTAREA") {
      setTextarea(input, question);
    } else {
      setProseMirrorText(input, question);
    }

    if (!autoSubmit) return { ok: true, submitted: false };

    // Give React a moment to enable the send button.
    await new Promise((r) => setTimeout(r, 150));
    const clicked = await clickWhenEnabled(findSubmitBtn);
    if (clicked) return { ok: true, submitted: true };

    // Fallback: dispatch Enter on the input.
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        which: 13,
        keyCode: 13,
        bubbles: true,
        cancelable: true
      })
    );
    return { ok: true, submitted: true, viaKey: true };
  };
})();
