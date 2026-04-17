/**
 * 通用缓存管理器，基于 chrome.storage.local 实现数据的持久化存储。
 * 供所有功能模块（翻译、汇总等）和 options page 共享使用。
 */
class CacheStore {
  static PREFIX = "cache:";

  /**
   * 根据页面 URL 生成缓存键（去除 hash 部分）
   * @param {string} url - 页面 URL
   * @returns {string} 带前缀的缓存键
   */
  static buildKey(url) {
    try {
      const u = new URL(url);
      u.hash = "";
      return CacheStore.PREFIX + u.toString();
    } catch {
      return CacheStore.PREFIX + url;
    }
  }

  /**
   * 加载缓存数据，过期或不存在返回 null
   * @param {string} key - 缓存键
   * @param {number} ttlDays - 缓存有效天数
   * @returns {Promise<object|null>} 缓存数据对象，过期或不存在返回 null
   */
  static async load(key, ttlDays) {
    try {
      const data = await chrome.storage.local.get(key);
      const entry = /** @type {{ timestamp?: number } | undefined} */ (data[key]);
      if (!entry) return null;

      const age = Date.now() - (entry.timestamp || 0);
      if (age > ttlDays * 86400_000) {
        chrome.storage.local.remove(key);
        return null;
      }
      return entry;
    } catch {
      return null;
    }
  }

  /**
   * 保存数据到缓存
   * @param {string} key - 缓存键
   * @param {string} pageUrl - 翻译的页面 URL
   * @param {object} data - 要缓存的数据
   * @param {string} model - 使用的模型名称（可选）
   */
  static async save(key, pageUrl, data, model) {
    try {
      await chrome.storage.local.set({
        [key]: {
          url: pageUrl,
          data,
          model: model || "",
          timestamp: Date.now()
        }
      });
    } catch (e) {
      console.warn("[CacheStore] save failed:", e);
    }
  }

  /**
   * 删除指定缓存
   * @param {string} key - 缓存键
   */
  static async remove(key) {
    await chrome.storage.local.remove(key);
  }

  /**
   * 获取所有缓存键
   * @returns {Promise<string[]>} 以 PREFIX 开头的缓存键数组
   */
  static async getAllKeys() {
    const all = await chrome.storage.local.get(null);
    return Object.keys(all).filter((k) => k.startsWith(CacheStore.PREFIX));
  }

  /**
   * 获取缓存统计信息（页面数量和占用空间）
   * @returns {Promise<{count: number, sizeBytes: number}>} 缓存统计
   */
  static async getStats() {
    const all = await chrome.storage.local.get(null);
    const cacheKeys = Object.keys(all).filter((k) => k.startsWith(CacheStore.PREFIX));
    const sizeBytes = JSON.stringify(
      Object.fromEntries(cacheKeys.map((k) => [k, all[k]]))
    ).length;
    return { count: cacheKeys.length, sizeBytes };
  }

  /**
   * 清除所有缓存
   * @returns {Promise<number>} 被清除的缓存数量
   */
  static async clearAll() {
    const cacheKeys = await CacheStore.getAllKeys();
    if (cacheKeys.length > 0) {
      await chrome.storage.local.remove(cacheKeys);
    }
    return cacheKeys.length;
  }
}
