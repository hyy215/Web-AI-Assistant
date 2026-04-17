/**
 * 设置页控制器，管理 LLM API 供应商配置和数据缓存。
 * API 配置为全局共享，所有功能模块（翻译、汇总等）共用同一套 LLM 配置。
 */
class OptionsController {
  static PROVIDERS = {
    qwen: { baseUrl: "https://dashscope.aliyuncs.com/compatible-mode", model: "qwen-plus" },
    openai: { baseUrl: "https://api.openai.com", model: "gpt-4o-mini" },
    deepseek: { baseUrl: "https://api.deepseek.com", model: "deepseek-chat" },
    moonshot: { baseUrl: "https://api.moonshot.cn", model: "moonshot-v1-8k" },
    custom: { baseUrl: "", model: "" }
  };

  constructor() {
    /** @type {HTMLSelectElement} */
    this.providerEl = document.querySelector("#provider");
    /** @type {HTMLInputElement} */
    this.apiBaseUrlEl = document.querySelector("#apiBaseUrl");
    /** @type {HTMLInputElement} */
    this.apiKeyEl = document.querySelector("#apiKey");
    /** @type {HTMLInputElement} */
    this.modelNameEl = document.querySelector("#modelName");
    /** @type {HTMLInputElement} */
    this.cacheTTLEl = document.querySelector("#cacheTTL");
    /** @type {HTMLElement} */
    this.cacheInfoEl = document.querySelector("#cacheInfo");
    /** @type {HTMLElement} */
    this.toastEl = document.querySelector("#toast");

    this.bindEvents();
    this.loadSettings();
    this.updateCacheInfo();
  }

  /**
   * 绑定页面事件
   */
  bindEvents() {
    this.providerEl.addEventListener("change", () => this.onProviderChange());
    document.querySelector("#saveBtn").addEventListener("click", () => this.saveSettings());
    document.querySelector("#clearCacheBtn").addEventListener("click", () => this.clearAllCache());
  }

  /**
   * 切换供应商时自动填充对应的 API 地址和模型名称
   */
  onProviderChange() {
    const provider = OptionsController.PROVIDERS[this.providerEl.value];
    if (provider) {
      this.apiBaseUrlEl.value = provider.baseUrl;
      this.modelNameEl.value = provider.model;
    }
  }

  /**
   * 从 chrome.storage.sync 加载已保存的设置并填充表单
   */
  async loadSettings() {
    /** @type {{ provider: string, apiBaseUrl: string, apiKey: string, modelName: string, cacheTTL: number }} */
    const data = await chrome.storage.sync.get({
      provider: "qwen",
      apiBaseUrl: OptionsController.PROVIDERS.qwen.baseUrl,
      apiKey: "",
      modelName: OptionsController.PROVIDERS.qwen.model,
      cacheTTL: 7
    });

    this.providerEl.value = data.provider;
    this.apiBaseUrlEl.value = data.apiBaseUrl;
    this.apiKeyEl.value = data.apiKey;
    this.modelNameEl.value = data.modelName;
    this.cacheTTLEl.value = String(data.cacheTTL);
  }

  /**
   * 校验并保存当前表单配置到 chrome.storage.sync
   */
  async saveSettings() {
    const settings = {
      provider: this.providerEl.value,
      apiBaseUrl: this.apiBaseUrlEl.value.trim(),
      apiKey: this.apiKeyEl.value.trim(),
      modelName: this.modelNameEl.value.trim(),
      cacheTTL: parseInt(this.cacheTTLEl.value, 10) || 7
    };

    if (!settings.apiBaseUrl || !settings.apiKey || !settings.modelName) {
      this.showToast("请填写完整的 API 配置");
      return;
    }

    await chrome.storage.sync.set(settings);
    this.showToast("设置已保存");
  }

  /**
   * 统计并显示当前缓存的页面数量和占用空间
   */
  async updateCacheInfo() {
    const { count, sizeBytes } = await CacheStore.getStats();

    const sizeStr =
      sizeBytes > 1024 * 1024
        ? (sizeBytes / 1024 / 1024).toFixed(1) + " MB"
        : sizeBytes > 1024
          ? (sizeBytes / 1024).toFixed(1) + " KB"
          : sizeBytes + " B";

    this.cacheInfoEl.textContent = `当前缓存：${count} 个页面，约 ${sizeStr}`;
  }

  /**
   * 清除所有翻译缓存
   */
  async clearAllCache() {
    const cleared = await CacheStore.clearAll();
    if (cleared === 0) {
      this.showToast("没有缓存需要清除");
      return;
    }
    this.showToast(`已清除 ${cleared} 个页面的缓存`);
    this.updateCacheInfo();
  }

  /**
   * 显示顶部 Toast 提示
   * @param {string} msg - 提示文字
   * @param {number} [duration=2000] - 显示时长（毫秒）
   */
  showToast(msg, duration = 2000) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add("show");
    setTimeout(() => this.toastEl.classList.remove("show"), duration);
  }
}

new OptionsController();
