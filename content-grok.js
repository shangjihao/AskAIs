// Grok at grok.com uses a textarea (aria-label "Ask Grok anything"). The
// submit button is identified by aria-label "Submit". We handle both the
// textarea and the contenteditable fallback for x.com/i/grok.

(() => {
  if (window.__ASK_AIS__) return;

  function findInput() {
    return (
      document.querySelector('textarea[aria-label*="Grok" i]') ||
      document.querySelector('textarea[placeholder*="Grok" i]') ||
      document.querySelector('textarea[placeholder*="Ask" i]') ||
      document.querySelector('div[contenteditable="true"][role="textbox"]') ||
      document.querySelector('div[contenteditable="true"]') ||
      document.querySelector("textarea")
    );
  }

  function findSubmitBtn(input) {
    const scope = input?.closest("form") || document;
    return (
      scope.querySelector('button[aria-label="Submit" i]') ||
      scope.querySelector('button[aria-label*="Send" i]') ||
      scope.querySelector('button[type="submit"]') ||
      document.querySelector('button[aria-label="Submit" i]') ||
      document.querySelector('button[aria-label*="Send" i]')
    );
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

  function setContentEditable(el, text) {
    el.focus();
    el.innerHTML = "";
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      el.appendChild(document.createTextNode(lines[i]));
      if (i < lines.length - 1) el.appendChild(document.createElement("br"));
    }
    el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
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
    if (!input) return { ok: false, error: "未找到 Grok 输入框" };

    input.focus();
    if (input.tagName === "TEXTAREA") {
      setTextarea(input, question);
    } else {
      setContentEditable(input, question);
    }

    if (!autoSubmit) return { ok: true, submitted: false };

    await new Promise((r) => setTimeout(r, 200));
    const clicked = await clickWhenEnabled(() => findSubmitBtn(input));
    if (clicked) return { ok: true, submitted: true };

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
