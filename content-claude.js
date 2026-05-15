// Claude uses a ProseMirror contenteditable in a form with an aria-label
// "Write your prompt to Claude". The submit button has aria-label="Send Message"
// (varies by locale/version) and lives inside the same form.

(() => {
  if (window.__ASK_AIS__) return;

  function findInput() {
    return (
      document.querySelector('div[contenteditable="true"].ProseMirror') ||
      document.querySelector('div[contenteditable="true"][role="textbox"]') ||
      document.querySelector('div[contenteditable="true"]')
    );
  }

  function findSubmitBtn(input) {
    // Prefer buttons within the same form/container as the input.
    const form = input?.closest("form, fieldset") || document;
    return (
      form.querySelector('button[aria-label*="Send" i]') ||
      form.querySelector('button[aria-label*="发送"]') ||
      form.querySelector('button[type="submit"]') ||
      document.querySelector('button[aria-label*="Send" i]')
    );
  }

  function setProseMirrorText(el, text) {
    el.focus();
    el.innerHTML = "";
    const lines = text.split("\n");
    const frag = document.createDocumentFragment();
    for (const line of lines) {
      const p = document.createElement("p");
      p.textContent = line || "";
      if (!line) p.appendChild(document.createElement("br"));
      frag.appendChild(p);
    }
    el.appendChild(frag);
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
    if (!input) return { ok: false, error: "未找到 Claude 输入框" };

    setProseMirrorText(input, question);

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
