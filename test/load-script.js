import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../extension');

/**
 * 加载扩展源文件并提取其中定义的类，通过 new Function 隔离执行。
 * 支持剥离 IIFE 包裹和初始化代码，仅返回类定义。
 *
 * @param {string} relativePath - 相对于 extension/ 目录的文件路径
 * @param {Record<string, any>} deps - 注入的依赖（如 chrome mock），作为函数参数传入
 * @param {{ stripInit?: boolean }} options - stripInit: 是否移除 "// --- 初始化功能模块 ---" 之后的代码
 * @returns {Record<string, Function>} 文件中定义的所有类
 */
export function loadScript(relativePath, deps = {}, options = {}) {
  const fullPath = resolve(ROOT, relativePath);
  let code = readFileSync(fullPath, 'utf-8');

  code = code.replace(/^\s*\(\s*\(\s*\)\s*=>\s*\{/, '');
  code = code.replace(/\}\s*\)\s*\(\s*\)\s*;\s*$/, '');

  if (options.stripInit) {
    code = code.replace(/\/\/\s*---\s*初始化功能模块[\s\S]*$/, '');
  }

  const classNames = [...code.matchAll(/^\s*class\s+(\w+)/gm)].map(m => m[1]);
  const returnStmt = classNames.length
    ? `\nreturn { ${classNames.join(', ')} };`
    : '';

  const depNames = Object.keys(deps);
  const depValues = Object.values(deps);

  const fn = new Function(...depNames, code + returnStmt);
  return fn(...depValues);
}
