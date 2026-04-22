(() => {
  /**
   * 段落提取器，通过单轮递归 DFS 遍历 DOM 树，识别并提取可翻译的英文文本段落。
   * 自顶向下递归，遇到叶子节点（子元素均为行内标签）即收集，遇到块级子元素则继续递归。
   */
  class SegmentExtractor {
    static SKIP_TAGS = new Set([
      "PRE", "CODE", "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "TEXTAREA", "INPUT"
    ]);
    static INLINE_TAGS = new Set([
      "A", "ABBR", "B", "BDO", "BR", "CITE", "CODE", "DFN", "EM", "I", "IMG",
      "KBD", "MARK", "Q", "S", "SAMP", "SMALL", "SPAN", "STRONG", "SUB",
      "SUP", "TIME", "U", "VAR", "WBR", "BUTTON", "LABEL"
    ]);

    /**
     * 提取页面中所有可翻译的英文段落
     * @returns {Array<{element: Element, text: string}>} 段落信息数组，包含 DOM 元素和提取的文本
     */
    extract() {
      const results = [];
      this.walk(document.body, results);
      return results;
    }

    /**
     * 递归遍历 DOM 子树，收集叶子文本节点
     * @param {Element} node - 当前遍历的父节点
     * @param {Array<{element: Element, text: string}>} results - 结果数组
     */
    walk(node, results) {
      for (const child of node.children) {
        if (SegmentExtractor.SKIP_TAGS.has(child.tagName)) continue;
        if (child.id === "__translator_bar__") continue;

        if (this.isLeafElement(child)) {
          this.addSegment(child, results);
        } else {
          this.walk(child, results);
        }
      }
    }

    /**
     * 判断元素是否为叶子节点（子元素均为行内标签）
     * @param {Element} el - 待判断的 DOM 元素
     * @returns {boolean} 是否为叶子节点
     */
    isLeafElement(el) {
      for (const child of el.children) {
        if (!SegmentExtractor.INLINE_TAGS.has(child.tagName)) return false;
      }
      return true;
    }

    /**
     * 将符合条件的元素添加到结果集
     * @param {Element} el - 待添加的 DOM 元素
     * @param {Array<{element: Element, text: string}>} results - 结果数组
     */
    addSegment(el, results) {
      const text = el.textContent?.replace(/\s+/g, " ").trim();
      if (!text || text.length < 2) return;
      if (!/[a-zA-Z]/.test(text)) return;
      results.push({ element: el, text });
    }
  }

  // 缓存逻辑已提取到 shared/cache-store.js (CacheStore)，各功能模块共享

  /**
   * 翻译进度条，在页面顶部固定显示翻译状态和进度
   */
  class TranslationOverlay {
    constructor() {
      /** @type {HTMLElement|null} */
      this.bar = null;
    }

    /**
     * 创建并显示顶部进度条
     */
    show() {
      const existing = document.getElementById("__translator_bar__");
      if (existing) existing.remove();

      this.bar = document.createElement("div");
      this.bar.id = "__translator_bar__";
      Object.assign(this.bar.style, {
        position: "fixed",
        top: "0",
        left: "0",
        right: "0",
        height: "36px",
        background: "linear-gradient(135deg, #4285f4, #34a853)",
        color: "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "13px",
        fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif",
        fontWeight: "500",
        zIndex: "2147483647",
        boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
        transition: "opacity 0.3s, transform 0.3s",
        transform: "translateY(0)"
      });
      document.documentElement.appendChild(this.bar);
    }

    /**
     * 更新进度条显示的文字
     * @param {string} text - 要显示的状态文字
     */
    update(text) {
      if (this.bar) this.bar.textContent = text;
    }

    /**
     * 移除进度条（带淡出动画）
     * @param {number} [delay=0] - 延迟多少毫秒后开始移除
     */
    remove(delay = 0) {
      const bar = this.bar;
      if (!bar) return;

      setTimeout(() => {
        bar.style.opacity = "0";
        bar.style.transform = "translateY(-100%)";
        setTimeout(() => bar.remove(), 300);
      }, delay);

      this.bar = null;
    }
  }

  /**
   * 页面翻译器，协调段落提取、API 调用、DOM 替换和缓存的主控制器
   */
  class PageTranslator {
    static BATCH_SIZE = 8;

    constructor() {
      /** @type {boolean} 是否正在翻译 */
      this.translating = false;
      /** @type {SegmentExtractor} */
      this.extractor = new SegmentExtractor();
      /** @type {TranslationOverlay} */
      this.overlay = new TranslationOverlay();
    }

    /**
     * 执行整页翻译流程
     * @param {object} config - 翻译配置（含 cacheTTL、modelName 等）
     * @param {boolean} forceRefresh - 是否强制刷新（忽略缓存）
     * @returns {Promise<{count: number, total: number, fromCache?: boolean}>} 翻译结果统计
     */
    async run(config, forceRefresh) {
      this.translating = true;
      this.overlay.show();
      this.overlay.update("正在准备翻译...");

      try {
        const cacheKey = CacheStore.buildKey(location.href);
        if (forceRefresh) await CacheStore.remove(cacheKey);

        const cached = forceRefresh ? null : await CacheStore.load(cacheKey, config.cacheTTL || 7);
        const segments = this.extractor.extract();

        if (segments.length === 0) {
          this.overlay.update("未找到可翻译的内容");
          this.overlay.remove(2000);
          return { count: 0, total: 0 };
        }

        if (cached) {
          this.overlay.update("从缓存加载...");
          const applied = this.applyCached(segments, cached.data.translations);
          this.overlay.remove(800);
          return { count: applied, total: segments.length, fromCache: true };
        }

        const translations = [];
        let done = 0;
        this.overlay.update(`正在翻译... 0/${segments.length}`);

        for (let i = 0; i < segments.length; i += PageTranslator.BATCH_SIZE) {
          const batch = segments.slice(i, i + PageTranslator.BATCH_SIZE);
          const texts = batch.map((s) => s.text);

          try {
            const result = await this.callApi(texts);
            for (let j = 0; j < batch.length; j++) {
              this.applyTranslation(batch[j].element, batch[j].text, result[j]);
              translations.push({ index: i + j, original: batch[j].text, translated: result[j] });
            }
          } catch (err) {
            console.error("[Translator] batch error:", err);
            for (let j = 0; j < batch.length; j++) {
              translations.push({ index: i + j, original: batch[j].text, translated: null });
            }
          }

          done = Math.min(i + PageTranslator.BATCH_SIZE, segments.length);
          this.overlay.update(`正在翻译... ${done}/${segments.length}`);
        }

        await CacheStore.save(cacheKey, location.href, { translations }, config.modelName);
        const successCount = translations.filter((t) => t.translated).length;
        this.overlay.update(`翻译完成 (${successCount}/${segments.length})`);
        this.overlay.remove(2000);
        return { count: successCount, total: segments.length };
      } finally {
        this.translating = false;
      }
    }

    /**
     * 通过 Background Service Worker 调用翻译 API
     * @param {string[]} segments - 待翻译文本数组
     * @returns {Promise<string[]>} 翻译结果数组
     */
    callApi(segments) {
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ type: "API_TRANSLATE", segments }, (resp) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else if (resp?.ok) {
            resolve(resp.results);
          } else {
            reject(new Error(resp?.error || "翻译请求失败"));
          }
        });
      });
    }

    /**
     * 将翻译结果写入 DOM 元素，保存原文到 data 属性
     * @param {Element} element - 目标 DOM 元素
     * @param {string} original - 原始英文文本
     * @param {string} translated - 翻译后的中文文本
     */
    applyTranslation(element, original, translated) {
      if (!translated) return;
      element.setAttribute("data-original-text", original);
      element.classList.add("translated");
      element.textContent = translated;
    }

    /**
     * 从缓存数据恢复翻译结果到页面 DOM
     * @param {Array<{element: Element, text: string}>} segments - 当前页面的段落信息
     * @param {Array<{original: string, translated: string|null}>} translations - 缓存的翻译数据
     * @returns {number} 成功恢复的翻译数量
     */
    applyCached(segments, translations) {
      const map = new Map(translations.map((t) => [t.original, t.translated]));
      let count = 0;
      for (const seg of segments) {
        const translated = map.get(seg.text);
        if (translated) {
          this.applyTranslation(seg.element, seg.text, translated);
          count++;
        }
      }
      return count;
    }
  }

  // --- 初始化功能模块 ---

  const translator = new PageTranslator();
  const collector = new ContentCollector();

  /**
   * Content Script 消息路由，根据 msg.type 分发到对应的功能模块。
   * 新增功能时，在此添加对应的 type 分支即可。
   */
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "START_TRANSLATE") {
      if (translator.translating) {
        sendResponse({ ok: false, error: "正在翻译中" });
        return;
      }
      translator.run(msg.config, !!msg.forceRefresh)
        .then((res) => sendResponse({ ok: true, ...res }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (msg.type === "COLLECT_ARTICLE_CONTENT") {
      try {
        const result = collector.collect();
        sendResponse({ ok: true, ...result });
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
      return;
    }

    if (msg.type === "GET_STATUS") {
      sendResponse({ translating: translator.translating });
      return;
    }
  });
})();
