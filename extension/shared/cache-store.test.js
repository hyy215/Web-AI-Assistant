import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { loadScript } from '../../test/load-script.js';
import { createChromeMock } from '../../test/chrome-mock.js';

let CacheStore;
let chromeMock;

beforeAll(() => {
  chromeMock = createChromeMock();
  const classes = loadScript('shared/cache-store.js', { chrome: chromeMock });
  CacheStore = classes.CacheStore;
});

beforeEach(() => {
  const local = chromeMock._storage.local;
  Object.keys(local).forEach(k => delete local[k]);
});

describe('CacheStore - 缓存生命周期', () => {
  it('save → load 完整读写往返', async () => {
    const key = CacheStore.buildKey('https://example.com/page');
    const data = { translations: [{ original: 'Hello', translated: '你好' }] };

    await CacheStore.save(key, 'https://example.com/page', data, 'gpt-4');

    const loaded = await CacheStore.load(key, 7);
    expect(loaded).not.toBeNull();
    expect(loaded.data).toEqual(data);
    expect(loaded.model).toBe('gpt-4');
    expect(loaded.url).toBe('https://example.com/page');
    expect(loaded.timestamp).toBeGreaterThan(0);
  });

  it('过期缓存返回 null', async () => {
    const key = CacheStore.buildKey('https://example.com/expired');
    await CacheStore.save(key, 'https://example.com/expired', { v: 1 }, 'model');

    chromeMock._storage.local[key].timestamp = Date.now() - 8 * 86400_000;

    const loaded = await CacheStore.load(key, 7);
    expect(loaded).toBeNull();
  });

  it('不存在的键返回 null', async () => {
    const loaded = await CacheStore.load('cache:nonexistent', 7);
    expect(loaded).toBeNull();
  });

  it('clearAll 仅清除缓存前缀条目，保留其他数据', async () => {
    await CacheStore.save(CacheStore.buildKey('https://a.com'), 'https://a.com', {}, 'm');
    await CacheStore.save(CacheStore.buildKey('https://b.com'), 'https://b.com', {}, 'm');
    chromeMock._storage.local['apiKey'] = 'secret';

    const cleared = await CacheStore.clearAll();
    expect(cleared).toBe(2);
    expect(chromeMock._storage.local['apiKey']).toBe('secret');

    const keys = await CacheStore.getAllKeys();
    expect(keys).toHaveLength(0);
  });

  it('getStats 返回正确的条目数和字节数', async () => {
    await CacheStore.save(CacheStore.buildKey('https://a.com'), 'https://a.com', { t: ['A'] }, 'm');
    await CacheStore.save(CacheStore.buildKey('https://b.com'), 'https://b.com', { t: ['B'] }, 'm');

    const stats = await CacheStore.getStats();
    expect(stats.count).toBe(2);
    expect(stats.sizeBytes).toBeGreaterThan(0);
  });
});

describe('CacheStore.buildKey - URL 到缓存键映射', () => {
  it('不同 hash 的同一 URL 生成相同的键', () => {
    const key1 = CacheStore.buildKey('https://example.com/page#section1');
    const key2 = CacheStore.buildKey('https://example.com/page#section2');
    const key3 = CacheStore.buildKey('https://example.com/page');

    expect(key1).toBe(key2);
    expect(key1).toBe(key3);
  });

  it('生成的键带有统一前缀', () => {
    const key = CacheStore.buildKey('https://example.com');
    expect(key.startsWith('cache:')).toBe(true);
  });

  it('不同路径的 URL 生成不同的键', () => {
    const key1 = CacheStore.buildKey('https://example.com/page-a');
    const key2 = CacheStore.buildKey('https://example.com/page-b');
    expect(key1).not.toBe(key2);
  });
});
