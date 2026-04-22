import { describe, it, expect, beforeAll } from 'vitest';
import { loadScript } from '../../test/load-script.js';

let LlmApi;

beforeAll(() => {
  const classes = loadScript('shared/llm-api.js', {});
  LlmApi = classes.LlmApi;
});

describe('LlmApi.buildApiUrl - OpenAI 兼容端点构建', () => {
  it('以 /v1 结尾的地址追加 chat/completions', () => {
    expect(LlmApi.buildApiUrl('https://api.openai.com/v1'))
      .toBe('https://api.openai.com/v1/chat/completions');
  });

  it('不以 /v1 结尾的地址追加 v1/chat/completions', () => {
    expect(LlmApi.buildApiUrl('https://api.example.com'))
      .toBe('https://api.example.com/v1/chat/completions');
  });

  it('自动去除尾部多余斜杠', () => {
    expect(LlmApi.buildApiUrl('https://api.openai.com/v1///'))
      .toBe('https://api.openai.com/v1/chat/completions');
  });

  it('处理仅有域名的地址', () => {
    expect(LlmApi.buildApiUrl('https://my-llm-proxy.com'))
      .toBe('https://my-llm-proxy.com/v1/chat/completions');
  });

  it('空字符串或 undefined 也能返回合法端点', () => {
    expect(LlmApi.buildApiUrl('')).toBe('/v1/chat/completions');
    expect(LlmApi.buildApiUrl(undefined)).toBe('/v1/chat/completions');
  });
});
