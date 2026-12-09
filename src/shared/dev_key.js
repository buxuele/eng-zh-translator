const DEV_CONFIG_PATH = "src/dev_config.json";

let cache = null;

// 只作为运行时兜底，不写入 chrome.storage：
// 早期实现会回写 settings，与设置页或测试的写入并发时会把接口地址与模型覆盖掉。
export function getDevKeys() {
  if (!cache) {
    cache = fetch(chrome.runtime.getURL(DEV_CONFIG_PATH))
      .then((res) => (res.ok ? res.json() : {}))
      .then((config) => ({
        openrouter: String(config.openrouterApiKey || "").trim(),
        nvidia: String(config.nvidiaApiKey || "").trim(),
        general: String(config.apiKey || "").trim(),
      }))
      .catch(() => ({ openrouter: "", nvidia: "", general: "" }));
  }
  return cache;
}

export function getDevConfigKey() {
  return getDevKeys().then((keys) => keys.general);
}
