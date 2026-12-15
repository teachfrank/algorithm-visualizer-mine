// @vitest-environment jsdom
/**
 * M5 数据层测试：项目类型、数据库、导入导出、分享链接。
 *
 * IndexedDB 在 jsdom 里没有，用 fake-indexeddb 之类的库通常要额外依赖；
 * 这里改为用 Dexie 的内存实现——Dexie 支持 `new Dexie(name, { indexedDB, IDBKeyRange })`，
 * 但为了不引入更多依赖，数据库相关的逻辑只测**纯逻辑部分**（normalize / share），
 * 真正的读写留给浏览器验证。
 *
 * 这是有意识的取舍：IndexedDB 的读写行为由浏览器保证，
 * 我们真正需要测的是「数据格式转换是否正确」。
 */
import { describe, expect, it } from 'vitest';
import {
  createEmptyProject,
  normalizeProject,
  PROJECT_SCHEMA_VERSION,
  type ProjectData,
} from '@/data/projectTypes';
import {
  buildShareUrl,
  decodeShare,
  encodeShare,
  exportToJson,
  importFromJson,
  isShareTooLong,
  MAX_SHARE_LENGTH,
  readShareFromLocation,
  suggestFileName,
} from '@/data/share';

describe('项目数据结构', () => {
  it('空项目自带 code.ts 与 README.md', () => {
    const project = createEmptyProject('测试');
    expect(project.title).toBe('测试');
    expect(project.files).toHaveLength(2);
    expect(project.files.map((f) => f.name)).toEqual(['code.ts', 'README.md']);
    expect(project.files[1].language).toBe('md');
  });

  it('normalizeProject 补齐缺失字段', () => {
    const result = normalizeProject({
      files: [{ name: 'a.ts', content: 'x' }],
    });
    expect(result.version).toBe(PROJECT_SCHEMA_VERSION);
    expect(result.title).toBe('未命名项目');
    expect(result.files[0].language).toBe('ts'); // 按扩展名推断
    expect(result.activeFileName).toBe('a.ts');
  });

  it('normalizeProject 拒绝空文件列表', () => {
    expect(() => normalizeProject({ files: [] })).toThrow(/没有任何文件/);
  });

  it('normalizeProject 拒绝非对象', () => {
    expect(() => normalizeProject(null)).toThrow();
    expect(() => normalizeProject('abc')).toThrow();
  });

  it('normalizeProject 会剔除没有名字的文件', () => {
    const result = normalizeProject({
      files: [{ content: 'no name' }, { name: 'ok.ts', content: 'y' }],
    });
    expect(result.files).toHaveLength(1);
    expect(result.files[0].name).toBe('ok.ts');
  });

  it('activeFileName 指向不存在的文件时回退到第一个', () => {
    const result = normalizeProject({
      files: [{ name: 'a.ts', content: '' }, { name: 'b.ts', content: '' }],
      activeFileName: 'nope.ts',
    });
    expect(result.activeFileName).toBe('a.ts');
  });

  it('非法的 language 会按扩展名重新推断', () => {
    const result = normalizeProject({
      files: [{ name: 'readme.md', language: 'banana', content: '' }],
    });
    expect(result.files[0].language).toBe('md');
  });
});

describe('JSON 导出 / 导入', () => {
  const sample: ProjectData = {
    version: PROJECT_SCHEMA_VERSION,
    title: '冒泡排序',
    files: [
      { name: 'code.ts', language: 'ts', content: 'const a = 1;' },
      { name: 'README.md', language: 'md', content: '# 标题' },
    ],
    activeFileName: 'code.ts',
  };

  it('★ 导出再导入得到等价数据', () => {
    const json = exportToJson(sample);
    const restored = importFromJson(json);

    expect(restored.title).toBe(sample.title);
    expect(restored.files).toEqual(sample.files);
    expect(restored.activeFileName).toBe('code.ts');
  });

  it('导出的 JSON 带 version 字段', () => {
    const json = exportToJson(sample);
    expect(JSON.parse(json).version).toBe(PROJECT_SCHEMA_VERSION);
  });

  it('导入非法 JSON 给出可读错误', () => {
    expect(() => importFromJson('not json')).toThrow(/合法的 JSON/);
  });

  it('导入缺少文件的项目给出可读错误', () => {
    expect(() => importFromJson('{"files":[]}')).toThrow(/没有任何文件/);
  });

  it('建议文件名会去掉非法字符', () => {
    expect(suggestFileName('a/b:c*d')).toBe('a_b_c_d.json');
    expect(suggestFileName('   ')).toBe('project.json');
  });
});

describe('分享链接', () => {
  const sample: ProjectData = {
    version: PROJECT_SCHEMA_VERSION,
    title: '测试项目',
    files: [{ name: 'code.ts', language: 'ts', content: 'const x = 1;' }],
    activeFileName: 'code.ts',
  };

  it('★ 编码后解码得到等价数据', () => {
    const encoded = encodeShare(sample);
    const decoded = decodeShare(encoded);

    expect(decoded).not.toBeNull();
    expect(decoded!.title).toBe(sample.title);
    expect(decoded!.files[0].content).toBe('const x = 1;');
  });

  it('★ 编码结果只含 URL 安全字符', () => {
    const encoded = encodeShare(sample);
    // 不能出现 & # ? 空格 等会破坏 URL 的字符
    expect(encoded).toMatch(/^[A-Za-z0-9+\-$_.!~*'()]*$/);
  });

  it('压缩确实有效：重复内容会变短', () => {
    const repetitive: ProjectData = {
      ...sample,
      files: [{ name: 'code.ts', language: 'ts', content: 'aaaaaaaaaa'.repeat(100) }],
    };
    const encoded = encodeShare(repetitive);
    const rawLength = JSON.stringify(repetitive).length;
    expect(encoded.length).toBeLessThan(rawLength / 3);
  });

  it('非法分享串返回 null 而不是抛错', () => {
    expect(decodeShare('!!!not-valid!!!')).toBeNull();
  });

  it('buildShareUrl 拼出带 #s= 的链接', () => {
    const url = buildShareUrl(sample, 'https://example.com/');
    expect(url.startsWith('https://example.com/#s=')).toBe(true);
  });

  it('readShareFromLocation 能从 hash 提取分享串', () => {
    const encoded = encodeShare(sample);
    expect(readShareFromLocation({ hash: `#s=${encoded}` })).toBe(encoded);
  });

  it('readShareFromLocation 对空 hash 返回 null', () => {
    expect(readShareFromLocation({ hash: '' })).toBeNull();
    expect(readShareFromLocation({ hash: '#other=1' })).toBeNull();
  });

  it('isShareTooLong 按阈值判断', () => {
    expect(isShareTooLong('a'.repeat(MAX_SHARE_LENGTH))).toBe(false);
    expect(isShareTooLong('a'.repeat(MAX_SHARE_LENGTH + 1))).toBe(true);
  });
});