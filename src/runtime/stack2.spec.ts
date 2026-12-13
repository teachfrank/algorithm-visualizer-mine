// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { inferCallerLine, parseV8Stack } from '@/runtime/stack';

describe('parseV8Stack', () => {
  it('解析带函数名的帧', () => {
    const stack = [
      'Error',
      '    at Object.delay (/src/runner.js:10:5)',
      '    at eval (usercode.js:12:8)',
      '    at Object.<anonymous> (/src/start.js:3:1)',
    ].join('\n');
    expect(parseV8Stack(stack)).toBe(11);
  });

  it('解析匿名帧（只有文件名）', () => {
    const stack = ['Error', '    at usercode.js:7:1'].join('\n');
    expect(parseV8Stack(stack)).toBe(6);
  });

  it('忽略不含 usercode.js 的帧', () => {
    const stack = ['Error', '    at foo (other.js:3:1)'].join('\n');
    expect(parseV8Stack(stack)).toBeUndefined();
  });

  it('空栈返回 undefined', () => {
    expect(parseV8Stack('')).toBeUndefined();
  });
});

describe('inferCallerLine', () => {
  it('能从 usercode.js 命名的脚本里回推调用行，且行号递增', () => {
    const source = ['const a = 1;', 'Tracer.delay();', 'Tracer.delay();'].join('\n');
    const fn = new Function('Tracer', `${source}\n//# sourceURL=usercode.js`);
    const lines: (number | undefined)[] = [];
    fn({
      delay() {
        lines.push(inferCallerLine());
      },
    });

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBeTypeOf('number');
    expect(lines[1]).toBeTypeOf('number');
    // 两次调用相隔一行，行号必须相差 1
    expect((lines[1] as number) - (lines[0] as number)).toBe(1);
  });

  it('匿名脚本推断不出行号时返回 undefined（不抛错）', () => {
    const fn = new Function('Tracer', 'Tracer.delay();');
    const lines: (number | undefined)[] = [];
    fn({ delay: () => lines.push(inferCallerLine()) });
    expect(lines[0]).toBeUndefined();
  });
});