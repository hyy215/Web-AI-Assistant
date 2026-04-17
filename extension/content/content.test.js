import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { loadScript } from '../../test/load-script.js';
import { createChromeMock } from '../../test/chrome-mock.js';

let SegmentExtractor;

beforeAll(() => {
  const chrome = createChromeMock();
  const classes = loadScript('content/content.js', { chrome, CacheStore: {} }, { stripInit: true });
  SegmentExtractor = classes.SegmentExtractor;
});

describe('SegmentExtractor - HTML 段落提取流程', () => {
  let extractor;

  beforeEach(() => {
    extractor = new SegmentExtractor();
    document.body.innerHTML = '';
  });

  it('提取标准英文段落（p / h1 / li）', () => {
    document.body.innerHTML = `
      <div>
        <h1>Article Title Here</h1>
        <p>First paragraph of the article.</p>
        <ul>
          <li>List item one for testing.</li>
          <li>List item two for testing.</li>
        </ul>
      </div>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(4);
    expect(results[0].text).toBe('Article Title Here');
    expect(results[1].text).toBe('First paragraph of the article.');
    expect(results[2].text).toBe('List item one for testing.');
    expect(results[3].text).toBe('List item two for testing.');
  });

  it('跳过纯中文 / 非英文段落', () => {
    document.body.innerHTML = `
      <div>
        <p>这是一段中文内容</p>
        <p>Hello English paragraph</p>
        <p>日本語テキスト</p>
        <p>又一段中文</p>
      </div>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(1);
    expect(results[0].text).toBe('Hello English paragraph');
  });

  it('跳过 pre / code / script / style 等标签', () => {
    document.body.innerHTML = `
      <div>
        <p>Visible text paragraph</p>
        <pre>This should be skipped code block</pre>
        <code>inline code also skipped</code>
        <script>var x = "script content";</script>
        <style>.foo { color: red; }</style>
        <noscript>noscript content</noscript>
      </div>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(1);
    expect(results[0].text).toBe('Visible text paragraph');
  });

  it('递归处理深层嵌套的块级结构', () => {
    document.body.innerHTML = `
      <article>
        <section>
          <div>
            <div>
              <p>Deeply nested paragraph here.</p>
            </div>
          </div>
        </section>
      </article>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(1);
    expect(results[0].text).toBe('Deeply nested paragraph here.');
  });

  it('过滤掉过短文本（少于 2 个字符）', () => {
    document.body.innerHTML = `
      <div>
        <p>A</p>
        <p>OK</p>
        <p>This is a proper sentence.</p>
      </div>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(2);
    expect(results[0].text).toBe('OK');
    expect(results[1].text).toBe('This is a proper sentence.');
  });

  it('将仅含行内子元素的 div/span 视为叶子节点并提取', () => {
    document.body.innerHTML = `
      <div>
        <div>
          <span>Part one</span> <strong>part two</strong> end of sentence.
        </div>
      </div>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(1);
    expect(results[0].text).toContain('Part one');
    expect(results[0].text).toContain('part two');
  });

  it('跳过 id 为 __translator_bar__ 的元素', () => {
    document.body.innerHTML = `
      <div>
        <p>Normal paragraph content</p>
        <div id="__translator_bar__">Translation in progress...</div>
      </div>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(1);
    expect(results[0].text).toBe('Normal paragraph content');
  });

  it('完整文章页面提取流程', () => {
    document.body.innerHTML = `
      <article>
        <h1>Understanding Modern JavaScript</h1>
        <p>JavaScript has evolved significantly over the past decade,
           with <strong>ES6</strong> and beyond introducing many new features.</p>
        <div class="code-section">
          <pre><code>const greeting = "hello world";</code></pre>
        </div>
        <p>这是一段中文评论，不应被提取。</p>
        <p>Arrow functions provide a concise syntax for writing
           function expressions with a <a href="#">lexical this binding</a>.</p>
        <footer>
          <p>Copyright 2024 All rights reserved.</p>
        </footer>
      </article>
    `;
    const results = extractor.extract();
    const texts = results.map(r => r.text);

    expect(texts).toContain('Understanding Modern JavaScript');
    expect(texts.some(t => t.includes('evolved significantly'))).toBe(true);
    expect(texts.some(t => t.includes('Arrow functions'))).toBe(true);
    expect(texts.some(t => t.includes('Copyright 2024'))).toBe(true);

    expect(texts.every(t => !t.includes('const greeting'))).toBe(true);
    expect(texts.every(t => !t.includes('中文评论'))).toBe(true);
  });

  it('返回的结果包含正确的 element 引用', () => {
    document.body.innerHTML = `
      <div>
        <p id="target">This paragraph should be extracted.</p>
      </div>
    `;
    const results = extractor.extract();
    expect(results).toHaveLength(1);
    expect(results[0].element).toBe(document.getElementById('target'));
    expect(results[0].element.tagName).toBe('P');
  });
});
