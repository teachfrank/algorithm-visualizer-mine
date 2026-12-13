import { describe, expect, it } from 'vitest';
import { ProtocolError, assertCommand, assertCommands } from './validate';

describe('assertCommand', () => {
  it('接受合法命令', () => {
    const command = { key: 'abc', method: 'set', args: [[1, 2]] };
    expect(assertCommand(command)).toEqual(command);
  });

  it('接受 key 为 null 的全局命令', () => {
    expect(assertCommand({ key: null, method: 'delay', args: [] })).toEqual({
      key: null,
      method: 'delay',
      args: [],
    });
  });

  it('拒绝非法 key', () => {
    expect(() => assertCommand({ key: 42, method: 'set', args: [] })).toThrow(ProtocolError);
  });

  it('拒绝空 method', () => {
    expect(() => assertCommand({ key: 'a', method: '', args: [] })).toThrow(ProtocolError);
  });

  it('拒绝非数组 args', () => {
    expect(() => assertCommand({ key: 'a', method: 'set', args: {} })).toThrow(ProtocolError);
  });

  it('拒绝非对象', () => {
    expect(() => assertCommand('nope')).toThrow(ProtocolError);
  });
});

describe('assertCommands', () => {
  it('整体校验并返回数组', () => {
    const commands = [
      { key: 'a', method: 'Array1DTracer', args: ['数组'] },
      { key: null, method: 'delay', args: [] },
    ];
    expect(assertCommands(commands)).toHaveLength(2);
  });

  it('拒绝非数组输入', () => {
    expect(() => assertCommands({})).toThrow(ProtocolError);
  });
});