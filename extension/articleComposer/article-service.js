/**
 * 文章整理服务，调用 LLM 把采集到的网页正文材料整理成结构化中文 Markdown 文章。
 * 写作风格严格遵循项目约定：模块化标题、按需使用表格/列表/代码块/引用块、全中文正文、
 * 技术名词保留英文、只依据给定材料不自行发挥。
 */
class ArticleService {
  static SYSTEM_PROMPT = [
    "你是一名资深技术文档编辑，负责把用户给出的网页正文材料整理成结构清晰的简体中文 Markdown 文章。",
    "",
    "结构：",
    "- 用 `#` 划分大模块，`##` 划分子主题；内容很长时可用 `###`，层级不超过三级。",
    "- 标题用中文，短而直接（单标题不超过约 10 个字），读标题能预判本节讲什么。",
    "",
    "信息呈现：",
    "- 表格：用于对比、规格对照或并列信息，列名要自解释（例如：`文件` / `何时加载` / `作用域`）。",
    "- 列表：并列项、选项用 `-` 无序列表；有先后顺序的步骤（先 A 后 B）用有序列表。",
    "- 代码块：配置或脚本须可复制后完整运行；需在文中说明时，在关键行后附简短文字或行内注释。",
    "- 引用块：用于提示、警告、补充说明；不承担正文主体论述。",
    "",
    "语言：",
    "- 正文用简体中文；专有名词、API、配置键、路径与标识符保留英文原文（如 `CLAUDE.md`、`paths:`）。",
    "- 短句优先，避免绕口；定义后可用「即」「例如」接一句说明。",
    "",
    "材料与边界：",
    "- 只依据用户提供的材料撰写与归纳，不补充未给出的数据、结论或背景。",
    "- 材料不足时在文末「材料缺口」一节明确说明，而不是推测或编造。",
    "",
    "输出：",
    "- 直接输出 Markdown 正文，不要使用 ```markdown 代码围栏包裹整篇文章，不要添加任何说明性前后缀。",
    "- 首行为一级标题 `#`，概括文章主题；正文按上述结构组织。"
  ].join("\n");

  static MAX_ATTEMPTS = 3;
  static REQUEST_TIMEOUT = 180_000;

  /**
   * 调用 LLM 把采集到的网页正文材料整理成 Markdown 文章
   * @param {{ apiBaseUrl: string, apiKey: string, modelName: string }} config - API 配置
   * @param {{ title: string, url: string, markdown: string }} payload - 正文材料
   * @returns {Promise<string>} 整理后的 Markdown 文章
   */
  async compose(config, payload) {
    if (!config?.apiKey) throw new Error("缺少 API Key，请先在设置中配置");
    if (!payload?.markdown) throw new Error("未提取到有效的网页正文");

    const apiUrl = LlmApi.buildApiUrl(config.apiBaseUrl);
    const body = JSON.stringify({
      model: config.modelName,
      temperature: 0.3,
      messages: [
        { role: "system", content: ArticleService.SYSTEM_PROMPT },
        { role: "user", content: this.buildUserPrompt(payload) }
      ]
    });

    let lastErr = null;
    for (let attempt = 1; attempt <= ArticleService.MAX_ATTEMPTS; attempt++) {
      try {
        const resp = await fetch(apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`
          },
          signal: AbortSignal.timeout(ArticleService.REQUEST_TIMEOUT),
          body
        });

        if (!resp.ok) {
          const txt = await resp.text().catch(() => "");
          throw new Error(`HTTP ${resp.status} ${resp.statusText}: ${txt.slice(0, 300)}`);
        }

        const data = await resp.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== "string" || !content.trim()) {
          throw new Error("模型返回格式异常：缺少 choices[0].message.content");
        }

        return this.sanitize(content);
      } catch (e) {
        lastErr = e;
        if (attempt < ArticleService.MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, 800 * attempt));
        }
      }
    }

    throw lastErr || new Error("整理文章失败（未知错误）");
  }

  /**
   * 构建 user 消息：附带页面元信息与 Markdown 初稿
   * @param {{ title: string, url: string, markdown: string }} payload - 正文材料
   * @returns {string} user 消息内容
   */
  buildUserPrompt(payload) {
    return [
      `原始页面标题：${payload.title || "（未知）"}`,
      `原始页面地址：${payload.url || "（未知）"}`,
      "",
      "以下是从该页面提取的结构化正文材料（Markdown 初稿），请据此整理成一篇结构清晰的中文 Markdown 文章：",
      "",
      "---",
      "",
      payload.markdown
    ].join("\n");
  }

  /**
   * 清洗模型输出：若整篇被 ```markdown 代码围栏包裹，则剥离外层围栏
   * @param {string} content - 模型原始输出
   * @returns {string} 清洗后的 Markdown 正文
   */
  sanitize(content) {
    let text = (content || "").trim();
    const fence = text.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
    if (fence) text = fence[1].trim();
    return text;
  }
}
