/**
 * Chrome 扩展 API 模拟工厂，用于测试环境中替代真实的 chrome.* API。
 * 内部维护独立的 storage 对象，支持 sync 和 local 两种存储。
 */
export function createChromeMock() {
  const storage = { sync: {}, local: {} };

  return {
    storage: {
      sync: {
        get: async (defaults) => ({ ...defaults, ...storage.sync }),
        set: async (data) => { Object.assign(storage.sync, data); },
      },
      local: {
        get: async (keyOrKeys) => {
          if (keyOrKeys === null) return { ...storage.local };
          if (typeof keyOrKeys === 'string') {
            return { [keyOrKeys]: storage.local[keyOrKeys] };
          }
          return {};
        },
        set: async (data) => { Object.assign(storage.local, data); },
        remove: async (keys) => {
          const arr = Array.isArray(keys) ? keys : [keys];
          arr.forEach(k => delete storage.local[k]);
        },
      },
    },
    runtime: {
      onMessage: { addListener: () => {} },
      sendMessage: () => {},
      lastError: null,
    },
    _storage: storage,
  };
}
