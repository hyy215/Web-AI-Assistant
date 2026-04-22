import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { loadScript } from '../../test/load-script.js';

let ArticleService;

beforeAll(() => {
  const classes = loadScript(
    'articleComposer/article-service.js',
    { LlmApi: { buildApiUrl: (u) => u + '/v1/chat/completions' } }
  );
  ArticleService = classes.ArticleService;
});

describe('ArticleService.sanitize - 模型输出清洗流程', () => {
  let service;

  beforeEach(() => {
    service = new ArticleService();
  });

  it('剥离整篇 ```markdown 围栏', () => {
    const input = '```markdown\n# 标题\n\n正文内容。\n```';
    expect(service.sanitize(input)).toBe('# 标题\n\n正文内容。');
  });

  it('剥离 ``` 无语言标识的整篇围栏', () => {
    const input = '```\n# 标题\n```';
    expect(service.sanitize(input)).toBe('# 标题');
  });

  it('没有围栏时保留原内容，仅裁掉首尾空白', () => {
    const input = '\n  # 标题\n\n正文。\n  ';
    expect(service.sanitize(input)).toBe('# 标题\n\n正文。');
  });

  it('空输入返回空字符串', () => {
    expect(service.sanitize('')).toBe('');
    expect(service.sanitize(undefined)).toBe('');
  });
});

describe('ArticleService.buildUserPrompt - user 消息构建', () => {
  let service;

  beforeEach(() => {
    service = new ArticleService();
  });

  it('user 消息包含标题、URL 与 Markdown 初稿', () => {
    const prompt = service.buildUserPrompt({
      title: '示例',
      url: 'https://example.com/p',
      markdown: '# 示例\n\n正文。'
    });
    expect(prompt).toContain('原始页面标题：示例');
    expect(prompt).toContain('原始页面地址：https://example.com/p');
    expect(prompt).toContain('# 示例\n\n正文。');
  });

  it('缺失的标题或 URL 显示为「（未知）」', () => {
    const prompt = service.buildUserPrompt({ title: '', url: '', markdown: '正文' });
    expect(prompt).toContain('原始页面标题：（未知）');
    expect(prompt).toContain('原始页面地址：（未知）');
  });
});

describe('ArticleService.compose - 入参校验', () => {
  let service;

  beforeEach(() => {
    service = new ArticleService();
  });

  it('缺少 apiKey 抛出友好错误', async () => {
    await expect(service.compose({ apiKey: '' }, { markdown: '# x' })).rejects.toThrow('API Key');
  });

  it('缺少 markdown 抛出友好错误', async () => {
    await expect(service.compose({ apiKey: 'k' }, { markdown: '' })).rejects.toThrow('网页正文');
  });
});
