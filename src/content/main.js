(() => {
  if (window.top !== window) return;

  let engine = null;
  let settings = null;

  function boot() {
    engine = window.EZ.createEngine(() => {});
    engine.loadSettings().then(maybeAutoTranslate);
  }

  function maybeAutoTranslate() {
    chrome.storage.local.get("settings").then(({ settings: stored }) => {
      settings = stored || {};
      const host = (location.hostname || "").toLowerCase();
      const list = Array.isArray(settings.autoTranslateHosts) ? settings.autoTranslateHosts : [];
      const hit = list.some((item) => {
        const domain = String(item || "").trim().toLowerCase().replace(/^\*\./, "");
        return domain && (host === domain || host.endsWith("." + domain));
      });
      if (!hit) return;
      // 密钥可能只存在于 .env 注入的运行时兜底里，内容脚本看不到，问一次后台。
      chrome.runtime.sendMessage({ t: "READY" }, (res) => {
        if (res && res.ok) engine.start({ auto: true });
      });
    });
  }

  function toggle() {
    const state = engine.getState();
    if (state.showingOriginal) {
      engine.reapply();
      engine.start();
      return;
    }
    if (engine.isActive()) {
      engine.restore();
      engine.stop();
      return;
    }
    engine.start({ force: true });
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.t !== "CMD") return false;
    if (!engine) boot();
    if (msg.cmd === "toggle") {
      toggle();
      sendResponse({ ok: true, state: engine.getState() });
      return true;
    }
    if (msg.cmd === "translate") {
      engine.start({ force: true });
      sendResponse({ ok: true, state: engine.getState() });
      return true;
    }
    if (msg.cmd === "restore") {
      engine.restore();
      engine.stop();
      sendResponse({ ok: true, state: engine.getState() });
      return true;
    }
    if (msg.cmd === "stop") {
      engine.stop();
      sendResponse({ ok: true, state: engine.getState() });
      return true;
    }
    if (msg.cmd === "retry") {
      engine.retry().then(() => sendResponse({ ok: true, state: engine.getState() }));
      return true;
    }
    if (msg.cmd === "rescan") {
      engine.scanAgain();
      sendResponse({ ok: true, state: engine.getState() });
      return true;
    }
    if (msg.cmd === "status") {
      sendResponse({ ok: true, state: engine.getState() });
      return true;
    }
    sendResponse({ ok: false, message: "未知指令" });
    return true;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    const next = changes.settings.newValue || {};
    const prev = changes.settings.oldValue || {};
    settings = next;
    if (!engine) return;
    if (prev.mode !== next.mode || prev.targetLang !== next.targetLang) {
      if (engine.isActive()) engine.start();
    }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
