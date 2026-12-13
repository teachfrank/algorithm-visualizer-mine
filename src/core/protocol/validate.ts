import type { ArgValue, Command } from './types';

export class ProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProtocolError';
  }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/**
 * 校验一条外来命令（来自 Worker、导入文件或分享链接）。
 * 任何不合法字段都会抛 ProtocolError，避免坏数据把解释器打崩。
 */
export const assertCommand = (value: unknown, index = 0): Command => {
  const where = `command[${index}]`;
  if (!isPlainObject(value)) throw new ProtocolError(`${where}: 不是对象`);

  const { key, method, args } = value;
  if (key !== null && typeof key !== 'string') {
    throw new ProtocolError(`${where}.key: 必须是字符串或 null`);
  }
  if (typeof method !== 'string' || method.length === 0) {
    throw new ProtocolError(`${where}.method: 必须是非空字符串`);
  }
  if (!Array.isArray(args)) {
    throw new ProtocolError(`${where}.args: 必须是数组`);
  }
  return { key, method, args: args as ArgValue[] };
};

/** 校验整个命令数组；返回浅拷贝后的数组。 */
export const assertCommands = (value: unknown): Command[] => {
  if (!Array.isArray(value)) throw new ProtocolError('命令流不是数组');
  return value.map((item, i) => assertCommand(item, i));
};