/**
 * LLM API 公共工具，封装多个功能模块共享的 OpenAI 兼容 API 调用细节。
 * 各功能模块（翻译、文章整理等）均通过此工具拼装请求地址，避免重复实现。
 */
class LlmApi {
  /**
   * 根据基础地址构建完整的 chat/completions 端点 URL
   * @param {string} baseUrl - API 基础地址
   * @returns {string} 完整的 chat/completions 端点地址
   */
  static buildApiUrl(baseUrl) {
    const base = (baseUrl || "").replace(/\/+$/, "");
    const endpoint = base.endsWith("/v1") ? "chat/completions" : "v1/chat/completions";
    return base + "/" + endpoint;
  }
}
