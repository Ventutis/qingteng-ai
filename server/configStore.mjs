import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_QR_BYTES = 500 * 1024;
const DEFAULT_FILE = fileURLToPath(new URL('./data/config.json', import.meta.url));
const fields = {
  openaiBaseUrl: ['OPENAI_BASE_URL', 'https://api.openai.com/v1'],
  openaiModel: ['OPENAI_MODEL', 'gpt-4o-mini'],
  openaiApiKey: ['OPENAI_API_KEY', ''],
  supportWechatId: ['SUPPORT_WECHAT_ID', ''],
  supportEmail: ['SUPPORT_EMAIL', ''],
  supportQrUrl: ['SUPPORT_QR_URL', ''],
  icpBeian: ['ICP_BEIAN', ''],
  freeTrialLimit: ['FREE_TRIAL_LIMIT', 10],
};
const invalid = (message) => Object.assign(new Error(message), { status: 400 });

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:\/\//i.test(value) && ['http:', 'https:'].includes(url.protocol)
      && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

export function isValidSupportQrUrl(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value) > MAX_QR_BYTES) return false;
  if (!value || isHttpUrl(value)) return true;
  const match = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value);
  return Boolean(match && Buffer.from(match[1], 'base64').toString('base64') === match[1]);
}

// Shared by saved updates and temporary connectivity-test overrides.
export function mergeConfigUpdate(current, updates) {
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) throw invalid('配置必须为 JSON 对象');
  const next = { ...current };
  if (Object.hasOwn(updates, 'clearApiKey') && typeof updates.clearApiKey !== 'boolean') {
    throw invalid('clearApiKey 必须为布尔值');
  }
  for (const key of Object.keys(fields)) {
    if (!Object.hasOwn(updates, key)) continue;
    let value = updates[key];
    if (key === 'freeTrialLimit') {
      if (!Number.isSafeInteger(value) || value < 0) throw invalid('免费体验次数必须为非负整数');
    } else {
      if (typeof value !== 'string') throw invalid(`${key} 必须为文本`);
      value = value.trim();
      if (['openaiApiKey', 'openaiBaseUrl', 'openaiModel'].includes(key) && !value) continue;
      if (key === 'supportQrUrl') {
        if (!isValidSupportQrUrl(value)) throw invalid('二维码须为 http(s) URL 或不超过 500KB 的 data:image/ Base64 图片');
      } else if (value.length > 4096 || /[\r\n\u0000]/.test(value)) {
        throw invalid(`${key} 过长或包含无效字符`);
      }
      if (key === 'openaiBaseUrl') {
        if (!isHttpUrl(value) || new URL(value).search || new URL(value).hash) throw invalid('Base URL 须为有效的 http(s) 地址，且不含查询参数');
        value = value.replace(/\/+$/, '');
      }
    }
    next[key] = value;
  }
  // Persist an explicit empty string so an environment key cannot reappear.
  if (updates.clearApiKey === true) next.openaiApiKey = '';
  return next;
}

export function createConfigStore(filePath, env = process.env) {
  const getFile = () => filePath || env.CONFIG_FILE || DEFAULT_FILE;
  function loadConfig() {
    let raw;
    try { raw = fs.readFileSync(getFile(), 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid saved config');
    return Object.fromEntries(Object.keys(fields).filter((key) => Object.hasOwn(data, key)).map((key) => [key, data[key]]));
  }
  function getEffectiveConfig() {
    const defaults = Object.fromEntries(Object.entries(fields).map(([key, [envKey, fallback]]) => {
      const value = String(env[envKey] ?? '').trim();
      if (key === 'freeTrialLimit') {
        const number = value ? Number(value) : fallback;
        return [key, Number.isSafeInteger(number) && number >= 0 ? number : fallback];
      }
      return [key, value || fallback];
    }));
    const effective = { ...defaults, ...loadConfig() };
    effective.openaiBaseUrl = effective.openaiBaseUrl.replace(/\/+$/, '');
    if (!isValidSupportQrUrl(effective.supportQrUrl)) effective.supportQrUrl = '';
    return effective;
  }
  function getAdminSafeConfig() {
    const { openaiApiKey, ...config } = getEffectiveConfig();
    return { ...config, hasApiKey: Boolean(openaiApiKey),
      maskedApiKey: openaiApiKey ? (openaiApiKey.length > 8 ? `sk-****${openaiApiKey.slice(-4)}` : '****') : '' };
  }
  function updateConfig(updates) {
    const next = mergeConfigUpdate(loadConfig(), updates);
    const file = getFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${crypto.randomUUID()}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      fs.chmodSync(tmp, 0o600);
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return getAdminSafeConfig();
  }
  return { loadConfig, getEffectiveConfig, getAdminSafeConfig, updateConfig };
}

const configStore = createConfigStore();
export const { getEffectiveConfig, getAdminSafeConfig, updateConfig } = configStore;
export default configStore;
