/**
 * 弹窗控制器，管理扩展弹窗的功能入口和状态展示。
 * 当前已实现：翻译功能。后续可扩展：内容汇总、AI 对话等。
 */
class PopupController {
  constructor() {
    /** @type {HTMLButtonElement} */
    this.translateBtn = document.querySelector("#translateBtn");
    /** @type {HTMLButtonElement} */
    this.refreshBtn = document.querySelector("#refreshBtn");
    /** @type {HTMLButtonElement} */
    this.composeBtn = document.querySelector("#composeBtn");
    /** @type {HTMLButtonElement} */
    this.settingsBtn = document.querySelector("#settingsBtn");
    /** @type {HTMLElement} */
    this.statusEl = document.querySelector("#status");
    /** @type {HTMLElement} */
    this.urlEl = document.querySelector("#currentUrl");

    this.bindEvents();
    this.init();
  }

  /**
   * 绑定按钮点击事件
   */
  bindEvents() {
    this.translateBtn.addEventListener("click", () => this.doTranslate(false));
    this.refreshBtn.addEventListener("click", () => this.doTranslate(true));
    this.composeBtn.addEventListener("click", () => this.doComposeArticle());
    this.settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());
  }

  /**
   * 初始化弹窗状态，检查当前页面和 API 配置
   */
  async init() {
    const tab = await this.getCurrentTab();
    if (!tab?.url) {
      this.urlEl.textContent = "无法获取当前页面";
      this.setTranslateButtons(false);
      return;
    }

    this.urlEl.textContent = tab.url;

    if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
      this.setTranslateButtons(false);
      this.setComposeButton(false);
      this.showStatus("无法在浏览器内部页面使用");
      return;
    }

    /** @type {{ apiBaseUrl: string, apiKey: string, modelName: string }} */
    const config = await chrome.storage.sync.get({ apiBaseUrl: "", apiKey: "", modelName: "" });
    if (!config.apiKey) {
      this.showStatus("请先在设置中配置 API Key");
    }
  }

  /**
   * 执行翻译操作
   * @param {boolean} forceRefresh - 是否强制刷新（忽略缓存）
   */
  async doTranslate(forceRefresh) {
    const tab = await this.getCurrentTab();
    if (!tab?.id || !tab.url) return;

    const config = await chrome.storage.sync.get({
      apiBaseUrl: "",
      apiKey: "",
      modelName: "",
      cacheTTL: 7
    });

    if (!config.apiKey) {
      this.showStatus("请先在设置中配置 API Key");
      return;
    }

    this.hideStatus();
    this.setTranslateButtons(false);

    try {
      await this.ensureContentScript(tab.id);

      const response = await chrome.tabs.sendMessage(tab.id, {
        type: "START_TRANSLATE",
        config,
        forceRefresh
      });

      if (response?.ok) {
        const src = response.fromCache ? "缓存加载" : "翻译完成";
        this.showStatus(`${src}：${response.count}/${response.total} 段`, false);
      } else {
        this.showStatus(response?.error || "翻译失败");
      }
    } catch (err) {
      this.showStatus("无法连接页面：" + (err.message || "请刷新后重试"));
    }

    this.setTranslateButtons(true);
  }

  /**
   * 执行「整理成文章」操作：采集正文 → 调用 LLM 整理 → 新标签页展示结果
   */
  async doComposeArticle() {
    const tab = await this.getCurrentTab();
    if (!tab?.id || !tab.url) return;

    /** @type {{ apiBaseUrl: string, apiKey: string, modelName: string }} */
    const config = await chrome.storage.sync.get({ apiBaseUrl: "", apiKey: "", modelName: "" });
    if (!config.apiKey) {
      this.showStatus("请先在设置中配置 API Key");
      return;
    }

    this.hideStatus();
    this.setComposeButton(false);

    try {
      await this.ensureContentScript(tab.id);

      this.showStatus("正在提取网页内容...", false);
      const collected = await chrome.tabs.sendMessage(tab.id, { type: "COLLECT_ARTICLE_CONTENT" });
      if (!collected?.ok) throw new Error(collected?.error || "无法提取网页内容");
      if (!collected.markdown) throw new Error("未提取到可用的正文");

      this.showStatus("正在整理成文章...", false);
      const composed = await chrome.runtime.sendMessage({
        type: "API_COMPOSE_ARTICLE",
        payload: {
          title: collected.title,
          url: collected.url,
          markdown: collected.markdown
        }
      });
      if (!composed?.ok) throw new Error(composed?.error || "整理失败");

      const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
      const draftKey = `article-draft:${id}`;
      await chrome.storage.local.set({
        [draftKey]: {
          id,
          title: collected.title,
          url: collected.url,
          markdown: composed.markdown,
          timestamp: Date.now()
        }
      });

      const viewerUrl = chrome.runtime.getURL(`articleComposer/article-viewer.html?id=${id}`);
      await chrome.tabs.create({ url: viewerUrl });
      this.showStatus("整理完成，已打开新标签页", false);
    } catch (err) {
      this.showStatus("整理失败：" + (err.message || "请重试"));
    }

    this.setComposeButton(true);
  }

  /**
   * 获取当前活动标签页
   * @returns {Promise<chrome.tabs.Tab|undefined>} 当前标签页信息
   */
  async getCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  /**
   * 确保目标标签页已注入 Content Script
   * @param {number} tabId - 标签页 ID
   */
  async ensureContentScript(tabId) {
    try {
      await chrome.tabs.sendMessage(tabId, { type: "GET_STATUS" });
    } catch {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [
          "shared/cache-store.js",
          "articleComposer/content-collector.js",
          "content/content.js"
        ]
      });
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ["content/tooltip.css"]
      });
    }
  }

  /**
   * 显示状态提示信息
   * @param {string} msg - 提示文字
   * @param {boolean} [isError=true] - 是否为错误信息（影响文字颜色）
   */
  showStatus(msg, isError = true) {
    this.statusEl.textContent = msg;
    this.statusEl.style.color = isError ? "#d93025" : "#1a73e8";
    this.statusEl.classList.add("show");
  }

  /**
   * 隐藏状态提示
   */
  hideStatus() {
    this.statusEl.classList.remove("show");
  }

  /**
   * 设置翻译相关按钮的启用/禁用状态
   * @param {boolean} enabled - 是否启用按钮
   */
  setTranslateButtons(enabled) {
    this.translateBtn.disabled = !enabled;
    this.refreshBtn.disabled = !enabled;
    this.translateBtn.textContent = enabled ? "翻译此页面" : "翻译中...";
  }

  /**
   * 设置「整理成文章」按钮的启用/禁用状态
   * @param {boolean} enabled - 是否启用按钮
   */
  setComposeButton(enabled) {
    this.composeBtn.disabled = !enabled;
    this.composeBtn.textContent = enabled ? "整理成文章" : "整理中...";
  }
}

new PopupController();
