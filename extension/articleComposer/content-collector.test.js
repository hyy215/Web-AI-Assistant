import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { loadScript } from '../../test/load-script.js';

let ContentCollector;

beforeAll(() => {
  const classes = loadScript('articleComposer/content-collector.js', {});
  ContentCollector = classes.ContentCollector;
});

describe('ContentCollector - 网页正文采集流程', () => {
  let collector;

  beforeEach(() => {
    collector = new ContentCollector();
    document.title = '示例文章标题';
    document.body.innerHTML = '';
  });

  it('按文档顺序采集标题、段落、列表、代码块、引用块', () => {
    document.body.innerHTML = `
      <article>
        <h1>主标题</h1>
        <p>第一段文字说明。</p>
        <h2>小节一</h2>
        <ul>
          <li>要点 A</li>
          <li>要点 B</li>
        </ul>
        <pre><code>const x = 1;</code></pre>
        <blockquote>引用内容</blockquote>
      </article>
    `;
    const { blocks } = collector.collect();
    const types = blocks.map((b) => b.type);
    expect(types).toEqual([
      'heading',
      'paragraph',
      'heading',
      'list-item',
      'list-item',
      'code',
      'quote'
    ]);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1, text: '主标题' });
    expect(blocks[5].text).toContain('const x = 1;');
  });

  it('跳过 script / style / nav / footer 等非正文区域', () => {
    document.body.innerHTML = `
      <main>
        <nav><a>导航链接</a></nav>
        <p>正文段落。</p>
        <script>var x = 1;</script>
        <style>.foo { color: red; }</style>
        <footer><p>页脚信息</p></footer>
      </main>
    `;
    const { blocks } = collector.collect();
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toBe('正文段落。');
  });

  it('优先使用 article / main / role=main 作为主区域', () => {
    document.body.innerHTML = `
      <div><p>不属于主区域的段落。</p></div>
      <article><p>主区域段落。</p></article>
    `;
    const { blocks } = collector.collect();
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toBe('主区域段落。');
  });

  it('toMarkdown 生成带一级标题与结构化段落的 Markdown 初稿', () => {
    document.title = '整理演示';
    document.body.innerHTML = `
      <article>
        <h2>背景</h2>
        <p>这里是背景段落。</p>
        <ul>
          <li>第一项</li>
          <li>第二项</li>
        </ul>
        <pre>code-line</pre>
      </article>
    `;
    const { markdown } = collector.collect();
    expect(markdown.startsWith('# 整理演示')).toBe(true);
    expect(markdown).toContain('### 背景');
    expect(markdown).toContain('这里是背景段落。');
    expect(markdown).toContain('- 第一项');
    expect(markdown).toContain('- 第二项');
    expect(markdown).toContain('```\ncode-line\n```');
  });

  it('深层嵌套容器仍能递归提取到段落', () => {
    document.body.innerHTML = `
      <article>
        <section>
          <div>
            <div>
              <p>深层嵌套段落内容。</p>
            </div>
          </div>
        </section>
      </article>
    `;
    const { blocks } = collector.collect();
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: 'paragraph', text: '深层嵌套段落内容。' });
  });

  it('空页面时返回空的 blocks 与仅含标题的 markdown', () => {
    document.title = '只有标题';
    document.body.innerHTML = '';
    const { blocks, markdown } = collector.collect();
    expect(blocks).toHaveLength(0);
    expect(markdown).toBe('# 只有标题');
  });
});
