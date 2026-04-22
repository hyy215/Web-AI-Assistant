/**
 * 轻量 Markdown 渲染器，将常用 Markdown 语法转换为安全的 HTML。
 * 仅覆盖文章展示所需的子集：标题、段落、列表、代码块、引用、表格、行内代码与强调、链接。
 * 不依赖第三方库，保持扩展体积可控。
 */
class MarkdownRenderer {
  /**
   * 将 Markdown 文本渲染为 HTML 字符串
   * @param {string} source - Markdown 源码
   * @returns {string} 对应的 HTML
   */
  render(source) {
    const lines = (source || "").replace(/\r\n?/g, "\n").split("\n");
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (/^```/.test(line)) {
        const lang = line.slice(3).trim();
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        const code = this.escape(buf.join("\n"));
        const langAttr = lang ? ` data-lang="${this.escape(lang)}"` : "";
        html.push(`<pre${langAttr}><code>${code}</code></pre>`);
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        html.push(`<h${level}>${this.renderInline(heading[2])}</h${level}>`);
        i++;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        html.push(`<blockquote>${this.renderInline(buf.join(" "))}</blockquote>`);
        continue;
      }

      if (this.isTableHeader(lines, i)) {
        const { tableHtml, next } = this.renderTable(lines, i);
        html.push(tableHtml);
        i = next;
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const { listHtml, next } = this.renderList(lines, i, "ul", /^\s*[-*+]\s+(.*)$/);
        html.push(listHtml);
        i = next;
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const { listHtml, next } = this.renderList(lines, i, "ol", /^\s*\d+\.\s+(.*)$/);
        html.push(listHtml);
        i = next;
        continue;
      }

      if (line.trim() === "") {
        i++;
        continue;
      }

      const buf = [line];
      i++;
      while (i < lines.length && lines[i].trim() !== "" && !this.isBlockStart(lines[i]) && !this.isTableHeader(lines, i)) {
        buf.push(lines[i]);
        i++;
      }
      html.push(`<p>${this.renderInline(buf.join(" "))}</p>`);
    }

    return html.join("\n");
  }

  /**
   * 判断某行是否是新块级结构的起点
   * @param {string} line - 待判定的行
   * @returns {boolean} 是否为块级起点
   */
  isBlockStart(line) {
    return (
      /^#{1,6}\s+/.test(line) ||
      /^```/.test(line) ||
      /^\s*>\s?/.test(line) ||
      /^\s*[-*+]\s+/.test(line) ||
      /^\s*\d+\.\s+/.test(line)
    );
  }

  /**
   * 判断当前位置是否是 GFM 表格的起始（紧跟分隔行）
   * @param {string[]} lines - 文本按行数组
   * @param {number} idx - 当前索引
   * @returns {boolean} 是否是表格起点
   */
  isTableHeader(lines, idx) {
    const header = lines[idx];
    const sep = lines[idx + 1];
    if (!header || !sep) return false;
    if (!/\|/.test(header)) return false;
    return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(sep);
  }

  /**
   * 渲染 GFM 表格
   * @param {string[]} lines - 文本按行数组
   * @param {number} start - 表头所在行索引
   * @returns {{ tableHtml: string, next: number }} 渲染结果与下一处理行
   */
  renderTable(lines, start) {
    const headerCells = this.splitRow(lines[start]);
    const rows = [];
    let i = start + 2;
    while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim() !== "") {
      rows.push(this.splitRow(lines[i]));
      i++;
    }
    const thead = "<tr>" + headerCells.map((c) => `<th>${this.renderInline(c)}</th>`).join("") + "</tr>";
    const tbody = rows
      .map((r) => "<tr>" + r.map((c) => `<td>${this.renderInline(c)}</td>`).join("") + "</tr>")
      .join("");
    return { tableHtml: `<table><thead>${thead}</thead><tbody>${tbody}</tbody></table>`, next: i };
  }

  /**
   * 拆分表格行，去除首尾的管道符
   * @param {string} row - 表格行文本
   * @returns {string[]} 单元格内容数组
   */
  splitRow(row) {
    return row.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((s) => s.trim());
  }

  /**
   * 渲染有序/无序列表
   * @param {string[]} lines - 文本按行数组
   * @param {number} start - 列表起始行索引
   * @param {string} tag - 列表标签名（`ul` 或 `ol`）
   * @param {RegExp} regex - 匹配列表项的正则
   * @returns {{ listHtml: string, next: number }} 渲染结果与下一处理行
   */
  renderList(lines, start, tag, regex) {
    const items = [];
    let i = start;
    while (i < lines.length && regex.test(lines[i])) {
      const m = lines[i].match(regex);
      items.push(m ? m[1] : "");
      i++;
    }
    const inner = items.map((t) => `<li>${this.renderInline(t)}</li>`).join("");
    return { listHtml: `<${tag}>${inner}</${tag}>`, next: i };
  }

  /**
   * 渲染行内语法：代码、粗体、斜体、链接
   * @param {string} text - 行内 Markdown 文本
   * @returns {string} 行内 HTML
   */
  renderInline(text) {
    const codeSlots = [];
    let safe = text.replace(/`([^`]+)`/g, (_, code) => {
      codeSlots.push(`<code>${this.escape(code)}</code>`);
      return `\u0000CODE${codeSlots.length - 1}\u0000`;
    });

    safe = this.escape(safe);

    safe = safe.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const safeHref = /^(https?:|mailto:|#|\/)/i.test(href) ? href : "#";
      return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    safe = safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    safe = safe.replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>");

    safe = safe.replace(/\u0000CODE(\d+)\u0000/g, (_, n) => codeSlots[Number(n)]);

    return safe;
  }

  /**
   * HTML 实体转义
   * @param {string} s - 待转义字符串
   * @returns {string} 转义后的字符串
   */
  escape(s) {
    return (s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}

/**
 * 文章查看器控制器，从 chrome.storage.local 读取整理结果并渲染展示；
 * 提供复制、下载、跳转原页面、切换预览/源码视图等能力。
 */
class ArticleViewer {
  constructor() {
    /** @type {HTMLElement} */
    this.titleEl = document.querySelector("#docTitle");
    /** @type {HTMLElement} */
    this.metaEl = document.querySelector("#docMeta");
    /** @type {HTMLElement} */
    this.previewEl = document.querySelector("#preview");
    /** @type {HTMLElement} */
    this.sourceEl = document.querySelector("#markdownSource");
    /** @type {HTMLElement} */
    this.toastEl = document.querySelector("#toast");
    /** @type {HTMLButtonElement} */
    this.copyBtn = document.querySelector("#copyBtn");
    /** @type {HTMLButtonElement} */
    this.downloadBtn = document.querySelector("#downloadBtn");
    /** @type {HTMLButtonElement} */
    this.openBtn = document.querySelector("#openBtn");
    /** @type {MarkdownRenderer} */
    this.renderer = new MarkdownRenderer();
    /** @type {{ id: string, title: string, url: string, markdown: string } | null} */
    this.draft = null;

    this.bindEvents();
    this.load();
  }

  /**
   * 绑定按钮和标签切换事件
   */
  bindEvents() {
    this.copyBtn.addEventListener("click", () => this.copyMarkdown());
    this.downloadBtn.addEventListener("click", () => this.downloadMarkdown());
    this.openBtn.addEventListener("click", () => this.openSource());

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => this.switchTab(tab.dataset.pane));
    });
  }

  /**
   * 从 URL 中读取草稿 id，并从 chrome.storage.local 加载文章内容
   */
  async load() {
    const params = new URLSearchParams(location.search);
    const id = params.get("id");
    if (!id) {
      this.renderEmpty("缺少文章 id 参数");
      return;
    }

    const key = `article-draft:${id}`;
    const store = await chrome.storage.local.get(key);
    const draft = store[key];
    if (!draft || !draft.markdown) {
      this.renderEmpty("未找到对应的文章草稿，可能已被清理");
      return;
    }

    this.draft = draft;
    this.titleEl.textContent = draft.title || "整理后的文章";
    document.title = `${draft.title || "整理后的文章"} - Web AI Assistant`;

    if (draft.url) {
      this.metaEl.innerHTML = `来源：<a href="${this.escapeAttr(draft.url)}" target="_blank" rel="noopener noreferrer">${this.escapeText(draft.url)}</a>`;
    } else {
      this.metaEl.textContent = "来源：未知";
    }

    this.sourceEl.textContent = draft.markdown;
    this.previewEl.innerHTML = this.renderer.render(draft.markdown);
  }

  /**
   * 切换预览 / 源码视图
   * @param {string} pane - 目标面板名称（`preview` 或 `source`）
   */
  switchTab(pane) {
    document.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.pane === pane);
    });
    document.querySelectorAll(".pane").forEach((p) => {
      p.classList.toggle("active", p.id === `pane-${pane}`);
    });
  }

  /**
   * 复制 Markdown 源码到剪贴板
   */
  async copyMarkdown() {
    if (!this.draft) return;
    try {
      await navigator.clipboard.writeText(this.draft.markdown);
      this.showToast("已复制 Markdown 到剪贴板");
    } catch (e) {
      this.showToast("复制失败：" + (e.message || "无剪贴板权限"));
    }
  }

  /**
   * 把 Markdown 作为 .md 文件下载
   */
  downloadMarkdown() {
    if (!this.draft) return;
    const blob = new Blob([this.draft.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const name = (this.draft.title || "article").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80) || "article";
    a.href = url;
    a.download = `${name}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /**
   * 在新标签页打开原始网页
   */
  openSource() {
    if (!this.draft?.url) return;
    window.open(this.draft.url, "_blank", "noopener,noreferrer");
  }

  /**
   * 在空状态下展示提示信息
   * @param {string} msg - 提示文字
   */
  renderEmpty(msg) {
    this.titleEl.textContent = "整理后的文章";
    this.metaEl.textContent = "";
    this.previewEl.innerHTML = `<div class="empty">${this.escapeText(msg)}</div>`;
    this.sourceEl.textContent = "";
    this.copyBtn.disabled = true;
    this.downloadBtn.disabled = true;
    this.openBtn.disabled = true;
  }

  /**
   * 顶部浮动提示
   * @param {string} msg - 提示文字
   * @param {number} [duration=1800] - 显示时长（毫秒）
   */
  showToast(msg, duration = 1800) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add("show");
    setTimeout(() => this.toastEl.classList.remove("show"), duration);
  }

  /**
   * 安全转义文本用于直接插入 innerHTML
   * @param {string} s - 原始文本
   * @returns {string} 转义后文本
   */
  escapeText(s) {
    return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /**
   * 安全转义文本用于 HTML 属性
   * @param {string} s - 原始文本
   * @returns {string} 转义后文本
   */
  escapeAttr(s) {
    return this.escapeText(s).replace(/"/g, "&quot;");
  }
}

new ArticleViewer();
