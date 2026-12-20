'use client';

import { getCompleteImageModels, getCompleteTextModels, loadRegistry } from '@/lib/flyreq-models';
import { LOCAL_STORAGE_KEYS } from '@/lib/storage-contract';

export const PROMPT_OPTIMIZE_ENABLED_KEY = LOCAL_STORAGE_KEYS.promptOptimizeEnabled;
export const PROMPT_OPTIMIZE_SETTING_EVENT = 'flyreq-prompt-optimize-setting-updated';

export function getStoredApiKey(): string {
  const registry = loadRegistry();
  const imageModel = getCompleteImageModels(registry)[0];
  const textModel = getCompleteTextModels(registry)[0];
  return imageModel?.apiKey || textModel?.apiKey || '';
}

export function setStoredApiKey(): boolean {
  return true;
}

export function removeStoredApiKey(): void {
  // 开源版改为模型级别独立存储，不再提供全局 key 写入口。
}

export function getApiKeyFromStorage(): string {
  return getStoredApiKey();
}

export function hasAnyApiKey(): boolean {
  return hasConfiguredImageModel() || hasConfiguredTextModel();
}

export function hasConfiguredImageModel(): boolean {
  const registry = loadRegistry();
  return getCompleteImageModels(registry).length > 0;
}

export function hasConfiguredTextModel(): boolean {
  const registry = loadRegistry();
  return getCompleteTextModels(registry).length > 0;
}

export function isPromptOptimizeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(PROMPT_OPTIMIZE_ENABLED_KEY) === 'true';
}

export function canEnablePromptOptimize(): boolean {
  return hasConfiguredTextModel();
}

export function setPromptOptimizeEnabled(enabled: boolean): boolean {
  if (typeof window === 'undefined') return false;
  if (enabled && !canEnablePromptOptimize()) return false;

  localStorage.setItem(PROMPT_OPTIMIZE_ENABLED_KEY, enabled ? 'true' : 'false');
  window.dispatchEvent(new Event(PROMPT_OPTIMIZE_SETTING_EVENT));
  return true;
}

/**
 * 从 localStorage 安全读取并解析 JSON 配置对象，数据损坏或非对象时回退为空对象。
 * @param key localStorage 键名。
 * @returns 解析后的部分配置对象。
 */
export function loadJsonFromStorage<T>(key: string): Partial<T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Partial<T>)
      : {};
  } catch {
    return {};
  }
}

/**
 * 将配置对象安全写入 localStorage，捕获配额溢出或隐私模式异常避免界面崩溃。
 * @param key localStorage 键名。
 * @param value 待序列化的配置对象。
 */
export function saveJsonToStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 忽略浏览器存储配额或无痕模式写入异常，保证主流程可用。
  }
}
