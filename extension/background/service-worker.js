importScripts("/shared/llm-api.js", "/articleComposer/article-service.js");

/**
 * 翻译服务，负责调用 LLM API 进行文本翻译
 * 包含请求队列管理，串行化 API 调用以避免并发速率限制
 */
class TranslateService {
  static SYSTEM_PROMPT = [
    "你是一个严格的翻译引擎。",
    "任务：把输入的英文逐段翻译为简体中文。",
    "要求：保持原意，不要添加、扩写、总结、评论、解释或任何额外信息；不要引入原文不存在的内容。",
    "输出：只返回一个 JSON 数组（array of strings），长度必须与输入数组一致；不要输出除 JSON 以外的任何字符。",
    "严禁合并或拆分段落：每个输入段落必须对应一个输出字符串（即使为空字符串也必须保留占位）。"
  ].join("\n");

  static MAX_ATTEMPTS = 4;
  static REQUEST_TIMEOUT = 120_000;

  constructor() {
    /** @type {Array<{config: object, segments: string[], resolve: Function, reject: Function}>} */
    this.queue = [];
    /** @type {boolean} */
    this.running = false;
  }

  /**
   * 批量翻译文本段落，包含重试机制
   * @param {object} config - API 配置（含 apiBaseUrl、apiKey、modelName）
   * @param {string[]} segments - 待翻译的文本段落数组
   * @returns {Promise<string[]>} 翻译后的文本数组，长度与输入一致
   */
  async translateBatch(config, segments) {
    const url = LlmApi.buildApiUrl(config.apiBaseUrl);
    const body = JSON.stringify({
      model: config.modelName,
      temperature: 0.2,
      messages: [
        { role: "system", content: TranslateService.SYSTEM_PROMPT },
        { role: "user", content: JSON.stringify({ segments }) }
      ]
    });

    let lastErr = null;

    for (let attempt = 1; attempt <= TranslateService.MAX_ATTEMPTS; attempt++) {
      try {
        const resp = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`
          },
          signal: AbortSignal.timeout(TranslateService.REQUEST_TIMEOUT),
          body
        });

        if (!resp.ok) {
          const txt = await resp.text().catch(() => "");
          throw new Error(`HTTP ${resp.status} ${resp.statusText}: ${txt.slice(0, 300)}`);
        }

        const data = await resp.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== "string") {
          throw new Error("模型返回格式异常：缺少 choices[0].message.content");
        }

        const parsed = this.parseResponse(content);
        if (parsed.length !== segments.length) {
          throw new Error(`段落数不匹配：输入 ${segments.length}，输出 ${parsed.length}`);
        }
        return parsed;
      } catch (e) {
        lastErr = e;
        if (attempt < TranslateService.MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, 600 * attempt));
        }
      }
    }

    throw lastErr || new Error("翻译失败（未知错误）");
  }

  /**
   * 解析模型返回的 JSON 字符串数组
   * @param {string} content - 模型返回的原始文本
   * @returns {string[]} 解析后的字符串数组
   */
  parseResponse(content) {
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      const m = content.match(/\[[\s\S]*\]/);
      if (!m) throw new Error(`模型返回不是有效 JSON: ${content.slice(0, 200)}`);
      parsed = JSON.parse(m[0]);
    }

    if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string")) {
      throw new Error("模型返回不是 string 数组");
    }
    return parsed;
  }

  /**
   * 将翻译请求加入串行队列
   * @param {object} config - API 配置
   * @param {string[]} segments - 待翻译的文本段落数组
   * @returns {Promise<string[]>} 翻译结果
   */
  enqueue(config, segments) {
    return new Promise((resolve, reject) => {
      this.queue.push({ config, segments, resolve, reject });
      this.drain();
    });
  }

  /**
   * 逐个消费队列中的翻译请求
   */
  async drain() {
    if (this.running || this.queue.length === 0) return;
    this.running = true;

    while (this.queue.length > 0) {
      const { config, segments, resolve, reject } = this.queue.shift();
      try {
        const results = await this.translateBatch(config, segments);
        resolve(results);
      } catch (e) {
        reject(e);
      }
    }

    this.running = false;
  }
}

// --- 初始化功能模块 ---

const translateService = new TranslateService();
const articleService = new ArticleService();

/**
 * 消息路由中心，根据 msg.type 分发到对应的功能模块处理。
 * 新增功能时，在此添加对应的 type 分支即可。
 */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "API_TRANSLATE") {
    chrome.storage.sync
      .get({ apiBaseUrl: "", apiKey: "", modelName: "" })
      .then((config) => translateService.enqueue(config, msg.segments))
      .then(
        (results) => sendResponse({ ok: true, results }),
        (err) => sendResponse({ ok: false, error: err.message })
      );
    return true;
  }

  if (msg.type === "API_COMPOSE_ARTICLE") {
    chrome.storage.sync
      .get({ apiBaseUrl: "", apiKey: "", modelName: "" })
      .then((config) => articleService.compose(config, msg.payload))
      .then(
        (markdown) => sendResponse({ ok: true, markdown }),
        (err) => sendResponse({ ok: false, error: err.message })
      );
    return true;
  }
});
