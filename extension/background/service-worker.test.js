import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { loadScript } from '../../test/load-script.js';
import { createChromeMock } from '../../test/chrome-mock.js';

let TranslateService;

beforeAll(() => {
  const chromeMock = createChromeMock();
  const classes = loadScript(
    'background/service-worker.js',
    { chrome: chromeMock },
    { stripInit: true }
  );
  TranslateService = classes.TranslateService;
});

describe('TranslateService.parseResponse - API 响应解析流程', () => {
  let service;

  beforeEach(() => {
    service = new TranslateService();
  });

  it('正确解析标准 JSON 字符串数组', () => {
    const result = service.parseResponse('["你好", "世界", "测试"]');
    expect(result).toEqual(['你好', '世界', '测试']);
  });

  it('从包含额外文本的响应中提取 JSON 数组', () => {
    const input = 'Here is the translation:\n["你好", "世界"]\nTranslation complete.';
    const result = service.parseResponse(input);
    expect(result).toEqual(['你好', '世界']);
  });

  it('处理包含特殊字符的翻译结果', () => {
    const result = service.parseResponse('["第一段\\n换行", "包含\\"引号\\"的文本"]');
    expect(result).toHaveLength(2);
    expect(result[0]).toContain('换行');
  });

  it('空数组视为有效响应', () => {
    const result = service.parseResponse('[]');
    expect(result).toEqual([]);
  });

  it('非数组 JSON（如对象）抛出异常', () => {
    expect(() => service.parseResponse('{"key": "value"}')).toThrow('不是 string 数组');
  });

  it('完全无效的文本抛出异常', () => {
    expect(() => service.parseResponse('This is not JSON')).toThrow('不是有效 JSON');
  });

  it('数组元素非字符串类型抛出异常', () => {
    expect(() => service.parseResponse('[1, 2, 3]')).toThrow('不是 string 数组');
    expect(() => service.parseResponse('[null, "text"]')).toThrow('不是 string 数组');
  });
});

describe('TranslateService.buildApiUrl - API 地址构建', () => {
  let service;

  beforeEach(() => {
    service = new TranslateService();
  });

  it('以 /v1 结尾的地址追加 chat/completions', () => {
    expect(service.buildApiUrl('https://api.openai.com/v1'))
      .toBe('https://api.openai.com/v1/chat/completions');
  });

  it('不以 /v1 结尾的地址追加 v1/chat/completions', () => {
    expect(service.buildApiUrl('https://api.example.com'))
      .toBe('https://api.example.com/v1/chat/completions');
  });

  it('自动去除尾部多余斜杠', () => {
    expect(service.buildApiUrl('https://api.openai.com/v1///'))
      .toBe('https://api.openai.com/v1/chat/completions');
  });

  it('处理仅有域名的地址', () => {
    expect(service.buildApiUrl('https://my-llm-proxy.com'))
      .toBe('https://my-llm-proxy.com/v1/chat/completions');
  });
});
