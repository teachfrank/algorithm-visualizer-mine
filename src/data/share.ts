import LZString from 'lz-string';
import { normalizeProject, PROJECT_SCHEMA_VERSION, type ProjectData } from '@/data/projectTypes';

/**
 * 导入导出与分享链接（M5-4 / M5-5）。
 *
 * 分享链接的设计：
 *  - 把整个项目 JSON 用 LZ-string 压缩成 URL 安全的字符串，放进 `#s=...`
 *  - 用 hash 而不是 query，因为 hash 不会被发送到服务器（纯前端，不泄露代码）
 *  - 浏览器地址栏一般能容纳 8k 左右；超了就提示用户改用导出文件
 */

/** 单个分享链接的压缩后字符串上限（字符数）。 */
export const MAX_SHARE_LENGTH = 8000;

/* ------------------------------------------------------------------ */
/* JSON 导出 / 导入                                                    */
/* ------------------------------------------------------------------ */

/** 导出成可下载的 JSON 文本（带缩进，方便人看）。 */
export const exportToJson = (data: ProjectData): string =>
  JSON.stringify({ ...data, version: PROJECT_SCHEMA_VERSION }, null, 2);

/** 从 JSON 文本解析出项目；格式不对会抛出可读的错误。 */
export const importFromJson = (text: string): ProjectData => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('不是合法的 JSON 文件');
  }
  return normalizeProject(parsed);
};

/** 建议的导出文件名。 */
export const suggestFileName = (title: string): string => {
  const safe = title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'project';
  return `${safe}.json`;
};

/* ------------------------------------------------------------------ */
/* 分享链接                                                            */
/* ------------------------------------------------------------------ */

/** 生成分享用的压缩串（不含 URL 前缀）。 */
export const encodeShare = (data: ProjectData): string => {
  const payload = JSON.stringify({
    version: PROJECT_SCHEMA_VERSION,
    title: data.title,
    files: data.files,
    activeFileName: data.activeFileName,
  });
  return LZString.compressToEncodedURIComponent(payload);
};

/** 解码分享串；失败返回 null（不抛错，调用方决定怎么提示）。 */
export const decodeShare = (encoded: string): ProjectData | null => {
  const text = LZString.decompressFromEncodedURIComponent(encoded);
  if (!text) return null;
  try {
    return normalizeProject(JSON.parse(text));
  } catch {
    return null;
  }
};

/** 拼出完整分享链接（相对路径，部署到任何域名都适用）。 */
export const buildShareUrl = (data: ProjectData, origin?: string): string => {
  const encoded = encodeShare(data);
  const base = origin ?? (typeof window !== 'undefined' ? window.location.href.split('#')[0] : '');
  return `${base}#s=${encoded}`;
};

/** 从当前 URL 读取分享串；没有返回 null。 */
export const readShareFromLocation = (location?: { hash: string }): string | null => {
  const hash = location?.hash ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const match = /[#&]s=([^&]+)/.exec(hash);
  return match ? decodeURIComponent(match[1]) : null;
};

/** 链接是否过长（超出浏览器地址栏安全范围）。 */
export const isShareTooLong = (url: string): boolean => url.length > MAX_SHARE_LENGTH;