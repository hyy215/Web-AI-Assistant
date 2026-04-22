/**
 * 网页正文采集器，遍历页面主要区域的 DOM，按文档顺序收集标题、段落、列表等块级内容，
 * 并产出一份 Markdown 初稿，供 LLM 进一步整理成正式文章。
 * 只采集语义明确的块级标签，忽略导航、脚注、脚本等非正文区域。
 */
class ContentCollector {
  static SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "NAV", "FOOTER", "HEADER", "ASIDE",
    "FORM", "IFRAME", "SVG", "TEXTAREA", "INPUT", "BUTTON"
  ]);
  static HEADING_TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6"]);
  static CONTAINER_TAGS = new Set([
    "ARTICLE", "MAIN", "SECTION", "DIV", "UL", "OL", "DL",
    "BODY", "HTML", "SPAN"
  ]);

  static MAX_DEPTH = 80;
  static MAX_BLOCKS = 400;
  static MAX_BLOCK_LENGTH = 4000;
  static MAX_TOTAL_LENGTH = 40000;

  /**
   * 提取当前页面的标题、URL、结构化块级材料与 Markdown 初稿
   * @returns {{ title: string, url: string, blocks: Array<{type: string, text: string, level?: number}>, markdown: string }} 采集结果
   */
  collect() {
    const title = (document.title || "").trim();
    const url = typeof location !== "undefined" ? location.href : "";
    const root = this.findMainRoot();
    const blocks = [];
    this.walk(root, blocks, 0);
    const markdown = this.toMarkdown(title, blocks);
    return { title, url, blocks, markdown };
  }

  /**
   * 定位正文主区域，优先使用语义化标签
   * @returns {Element} 主区域元素，若无则回退到 document.body
   */
  findMainRoot() {
    return (
      document.querySelector("article") ||
      document.querySelector("main") ||
      document.querySelector('[role="main"]') ||
      document.body
    );
  }

  /**
   * 递归遍历容器子元素，收集块级内容
   * @param {Element} node - 当前容器节点
   * @param {Array<object>} blocks - 收集结果数组
   * @param {number} depth - 当前递归深度
   */
  walk(node, blocks, depth) {
    if (!node || depth > ContentCollector.MAX_DEPTH) return;
    if (blocks.length >= ContentCollector.MAX_BLOCKS) return;

    for (const child of node.children) {
      if (ContentCollector.SKIP_TAGS.has(child.tagName)) continue;
      if (child.id === "__translator_bar__") continue;
      this.processNode(child, blocks, depth + 1);
      if (blocks.length >= ContentCollector.MAX_BLOCKS) return;
    }
  }

  /**
   * 按标签类型把元素转为块级材料，未识别的容器则继续向下递归
   * @param {Element} el - 当前元素
   * @param {Array<object>} blocks - 收集结果数组
   * @param {number} depth - 当前递归深度
   */
  processNode(el, blocks, depth) {
    const tag = el.tagName;

    if (ContentCollector.HEADING_TAGS.has(tag)) {
      const text = this.normalizeText(el.textContent);
      if (text) blocks.push({ type: "heading", level: Number(tag[1]), text: this.truncate(text) });
      return;
    }

    if (tag === "P") {
      const text = this.normalizeText(el.textContent);
      if (text.length >= 2) blocks.push({ type: "paragraph", text: this.truncate(text) });
      return;
    }

    if (tag === "LI") {
      const text = this.normalizeText(el.textContent);
      if (text) blocks.push({ type: "list-item", text: this.truncate(text) });
      return;
    }

    if (tag === "PRE") {
      const text = (el.textContent || "").replace(/\s+$/, "");
      if (text) blocks.push({ type: "code", text: this.truncate(text) });
      return;
    }

    if (tag === "BLOCKQUOTE") {
      const text = this.normalizeText(el.textContent);
      if (text) blocks.push({ type: "quote", text: this.truncate(text) });
      return;
    }

    if (ContentCollector.CONTAINER_TAGS.has(tag)) {
      this.walk(el, blocks, depth);
    }
  }

  /**
   * 折叠连续空白，去除首尾空白
   * @param {string|null|undefined} raw - 原始文本
   * @returns {string} 规整后的文本
   */
  normalizeText(raw) {
    return (raw || "").replace(/\s+/g, " ").trim();
  }

  /**
   * 截断单个块的过长文本，保留可读的前缀
   * @param {string} text - 待截断文本
   * @returns {string} 截断后的文本
   */
  truncate(text) {
    if (text.length <= ContentCollector.MAX_BLOCK_LENGTH) return text;
    return text.slice(0, ContentCollector.MAX_BLOCK_LENGTH) + "…";
  }

  /**
   * 把结构化块级材料序列化为 Markdown 初稿
   * @param {string} title - 页面标题，作为一级标题
   * @param {Array<object>} blocks - 结构化块级材料
   * @returns {string} Markdown 初稿
   */
  toMarkdown(title, blocks) {
    const lines = [];
    if (title) {
      lines.push("# " + title, "");
    }

    for (const b of blocks) {
      if (b.type === "heading") {
        const level = Math.min(Math.max((b.level || 2) + 1, 2), 6);
        lines.push("#".repeat(level) + " " + b.text, "");
      } else if (b.type === "paragraph") {
        lines.push(b.text, "");
      } else if (b.type === "list-item") {
        lines.push("- " + b.text);
      } else if (b.type === "code") {
        lines.push("```", b.text, "```", "");
      } else if (b.type === "quote") {
        lines.push("> " + b.text, "");
      }
    }

    let md = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (md.length > ContentCollector.MAX_TOTAL_LENGTH) {
      md = md.slice(0, ContentCollector.MAX_TOTAL_LENGTH) + "\n\n[材料过长，已截断]";
    }
    return md;
  }
}
