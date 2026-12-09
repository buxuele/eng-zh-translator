import { DEFAULTS, ENDPOINT_DEFAULTS, LANGS, MSG, parseBlacklist, formatBytes } from "./shared/config.js";
import { getDevKeys } from "./shared/dev_key.js";

const $ = (id) => document.getElementById(id);
let settings = { ...DEFAULTS };
let saveTimer = null;
let devKeys = { openrouter: "", nvidia: "" };

const NUMERIC = ["prefetchScreens", "batchSegments", "batchChars", "concurrency", "maxTokens", "temperature", "cacheLimit", "cacheMaxMB", "cacheTtlDays", "idleFillMaxChars"];
const BOOLEAN = ["flashHighlight"];
const PROVIDERS = ["openrouter", "nvidia"];

function endpoints() {
  const list = Array.isArray(settings.endpoints) ? settings.endpoints : [];
  return PROVIDERS.map((id) => {
    const preset = ENDPOINT_DEFAULTS.find((item) => item.id === id);
    const found = list.find((item) => item.id === id);
    return {
      id,
      label: (found && found.label) || preset.label,
      baseUrl: (found && found.baseUrl) || preset.baseUrl,
      apiKey: (found && found.apiKey) || "",
      models: (found && Array.isArray(found.models) && found.models.length ? found.models : preset.models).slice(),
    };
  });
}

function writeEndpoints(next) {
  settings.endpoints = next;
}

function flashSaved(text) {
  const el = $("saveState");
  el.textContent = text;
  el.className = "chip";
}

async function save() {
  await chrome.storage.local.set({ settings });
  flashSaved("已保存");
}

function scheduleSave() {
  flashSaved("保存中");
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}

function fillSelect(sel, items, value) {
  sel.innerHTML = "";
  const values = items.slice();
  if (value && !values.some((v) => v.value === value)) values.unshift({ value, label: value });
  for (const item of values) {
    const opt = document.createElement("option");
    opt.value = item.value;
    opt.textContent = item.label;
    sel.appendChild(opt);
  }
  sel.value = value;
}

function render() {
  const list = endpoints();
  const openrouter = list.find((item) => item.id === "openrouter");
  const nvidia = list.find((item) => item.id === "nvidia");
  $("openrouterKey").value = openrouter.apiKey;
  $("nvidiaKey").value = nvidia.apiKey;
  $("openrouterKey").placeholder = devKeys.openrouter ? "留空则使用 .env 里的密钥" : "sk-or-v1-...";
  $("nvidiaKey").placeholder = devKeys.nvidia ? "留空则使用 .env 里的密钥" : "nvapi-...";
  $("openrouterModels").value = openrouter.models.join("\n");
  $("nvidiaModels").value = nvidia.models.join("\n");

  fillSelect($("targetLang"), LANGS.map((l) => ({ value: l.id, label: l.label })), settings.targetLang);
  $("mode").value = settings.mode;
  $("scope").value = settings.scope || "all";
  $("idleFill").value = settings.idleFill === true ? "on" : settings.idleFill === false ? "off" : settings.idleFill;
  $("reasoning").value = settings.reasoning || "off";
  $("blacklist").value = Array.isArray(settings.blacklist) ? settings.blacklist.join("\n") : "";
  $("autoTranslate").value = Array.isArray(settings.autoTranslateHosts) ? settings.autoTranslateHosts.join("\n") : "";
  updateBlacklistState();
  updateAutoState();
  for (const key of BOOLEAN) $(key).checked = !!settings[key];
  for (const key of NUMERIC) $(key).value = settings[key];
}

function updateBlacklistState() {
  const el = $("blacklistState");
  const { valid, invalid } = parseBlacklist($("blacklist").value);
  if (!valid.length) {
    el.textContent = invalid.length ? `已忽略 ${invalid.length} 个无效项，当前没有生效的域名` : "未设置，所有站点都会翻译";
    el.className = invalid.length ? "result err" : "result";
    return;
  }
  el.textContent = `已设置 ${valid.length} 个域名，其子域名同样命中${invalid.length ? `，已忽略 ${invalid.length} 个无效项` : ""}`;
  el.className = invalid.length ? "result err" : "result ok";
}

function updateAutoState() {
  const el = $("autoState");
  const { valid, invalid } = parseBlacklist($("autoTranslate").value);
  if (!valid.length) {
    el.textContent = invalid.length ? `已忽略 ${invalid.length} 个无效项，当前没有自动翻译的站点` : "未设置，需要手动点翻译";
    el.className = invalid.length ? "result err" : "result";
    return;
  }
  el.textContent = `已设置 ${valid.length} 个域名，打开即自动翻译${invalid.length ? `，已忽略 ${invalid.length} 个无效项` : ""}`;
  el.className = invalid.length ? "result err" : "result ok";
}

function setKey(id, value) {
  const list = endpoints();
  const hit = list.find((item) => item.id === id);
  hit.apiKey = value.trim();
  writeEndpoints(list);
}

function setModels(id, text) {
  const list = endpoints();
  const hit = list.find((item) => item.id === id);
  hit.models = text.split("\n").map((line) => line.trim()).filter(Boolean);
  writeEndpoints(list);
}

function wireKeyToggle(buttonId, inputId) {
  $(buttonId).addEventListener("click", () => {
    const input = $(inputId);
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    $(buttonId).textContent = showing ? "显示" : "隐藏";
  });
}

function wire() {
  wireKeyToggle("showOpenrouter", "openrouterKey");
  wireKeyToggle("showNvidia", "nvidiaKey");

  $("openrouterKey").addEventListener("input", () => {
    setKey("openrouter", $("openrouterKey").value);
    scheduleSave();
  });
  $("nvidiaKey").addEventListener("input", () => {
    setKey("nvidia", $("nvidiaKey").value);
    scheduleSave();
  });
  $("openrouterModels").addEventListener("input", () => {
    setModels("openrouter", $("openrouterModels").value);
    scheduleSave();
  });
  $("nvidiaModels").addEventListener("input", () => {
    setModels("nvidia", $("nvidiaModels").value);
    scheduleSave();
  });

  $("targetLang").addEventListener("change", () => { settings.targetLang = $("targetLang").value; scheduleSave(); });
  $("mode").addEventListener("change", () => { settings.mode = $("mode").value; scheduleSave(); });
  $("scope").addEventListener("change", () => { settings.scope = $("scope").value; scheduleSave(); });
  $("reasoning").addEventListener("change", () => { settings.reasoning = $("reasoning").value; scheduleSave(); });
  $("idleFill").addEventListener("change", () => { settings.idleFill = $("idleFill").value; scheduleSave(); });
  for (const key of BOOLEAN) $(key).addEventListener("change", () => { settings[key] = $(key).checked; scheduleSave(); });
  for (const key of NUMERIC) {
    $(key).addEventListener("change", () => {
      const n = Number($(key).value);
      if (Number.isFinite(n)) settings[key] = n;
      $(key).value = settings[key];
      scheduleSave();
      if (key === "cacheLimit" || key === "cacheMaxMB" || key === "cacheTtlDays") {
        setTimeout(refreshStats, 500);
      }
    });
  }
  $("blacklist").addEventListener("input", () => {
    settings.blacklist = parseBlacklist($("blacklist").value).valid;
    updateBlacklistState();
    scheduleSave();
  });
  $("autoTranslate").addEventListener("input", () => {
    settings.autoTranslateHosts = parseBlacklist($("autoTranslate").value).valid;
    updateAutoState();
    scheduleSave();
  });

  $("test").addEventListener("click", async () => {
    const el = $("testResult");
    el.textContent = "正在请求首选模型";
    el.className = "result";
    const res = await chrome.runtime.sendMessage({ t: MSG.TEST, text: "The extension streams translations while you scroll." });
    if (!res || !res.ok) {
      el.textContent = `失败：${res ? res.message : "扩展无响应"}${res && res.detail ? `（接口原文：${res.detail}）` : ""}`;
      el.className = "result err";
      return;
    }
    el.textContent = `成功，${res.model}，用时 ${res.ms} 毫秒，返回：${res.text}`;
    el.className = "result ok";
    refreshStats();
  });

  $("purgeCache").addEventListener("click", async () => {
    const res = await chrome.runtime.sendMessage({ t: MSG.CACHE_PURGE });
    $("clearResult").textContent = res && res.ok ? `已清理 ${res.removed} 条过期缓存` : "清理失败";
    $("clearResult").className = res && res.ok ? "result ok" : "result err";
    refreshStats();
  });

  $("clearCache").addEventListener("click", async () => {
    const res = await chrome.runtime.sendMessage({ t: MSG.CLEAR_CACHE });
    $("clearResult").textContent = res && res.ok ? `已删除 ${res.removed} 条缓存` : "清理失败";
    $("clearResult").className = res && res.ok ? "result ok" : "result err";
    refreshStats();
  });

  $("reset").addEventListener("click", async () => {
    settings = { ...DEFAULTS };
    render();
    await save();
  });
}

async function refreshStats() {
  const res = await chrome.runtime.sendMessage({ t: MSG.STATS });
  if (!res || !res.ok) return;
  const countLimit = res.cacheLimit > 0 ? `上限 ${res.cacheLimit} 条` : "条数不限";
  const byteLimit = res.cacheMaxMB > 0 ? ` / ${res.cacheMaxMB} MB` : "";
  const ttl = res.cacheTtlDays > 0 ? `，${res.cacheTtlDays} 天过期` : "，不按时间过期";
  $("cacheCount").textContent = `${res.cacheEntries} 条，${countLimit}，占用约 ${formatBytes(res.cacheBytes)}${byteLimit}${ttl}`;
  if (res.cacheError) {
    $("clearResult").textContent = res.cacheError;
    $("clearResult").className = "result err";
  }
  $("rateState").textContent = res.rate.remainingTokens === null ? "暂无数据，发起一次翻译后显示" : `剩余 ${res.rate.remainingTokens} / ${res.rate.limitTokens} tokens`;
}

async function init() {
  devKeys = await getDevKeys();
  const stored = await chrome.storage.local.get("settings");
  settings = { ...DEFAULTS, ...(stored.settings || {}) };
  render();
  wire();
  flashSaved("已保存");
  await refreshStats();
}

init();
