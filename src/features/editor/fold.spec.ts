/**
 * tracer 注释块折叠（M3-1）的单元测试。
 *
 * 测的是 `findFoldRange` 这个纯函数——它只依赖 EditorState，
 * 不需要真的把编辑器挂到 DOM 上，所以能跑得很快、很稳。
 */
import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { findFoldRange, foldTracerBlocks } from '@/features/editor/fold';

const stateOf = (text: string): EditorState => EditorState.create({ doc: text });

/** 折行号（1 基），便于断言。 */
const foldsOf = (text: string): number[] => {
  const state = stateOf(text);
  const lines: number[] = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    if (findFoldRange(state, state.doc.line(n).from)) lines.push(n);
  }
  return lines;
};

describe('findFoldRange', () => {
  it('识别 // visualize { … // } 包裹的真实代码', () => {
    const state = stateOf(['// visualize {', "const t = new Array1DTracer('数组');", '// }'].join('\n'));
    const range = findFoldRange(state, state.doc.line(1).from);
    expect(range).not.toBeNull();
    // 折叠从第 1 行行尾开始，到第 3 行行尾结束 → 折叠后仍看得到 `// visualize {`
    expect(range!.from).toBe(state.doc.line(1).to);
    expect(range!.to).toBe(state.doc.line(3).to);
  });

  it('连续多个块都能识别', () => {
    const text = [
      '// visualize {', //
      'const a = 1;',
      '// }',
      '',
      'const x = 2;',
      '',
      '// visualize {',
      'const b = 3;',
      '// }',
    ].join('\n');
    expect(foldsOf(text)).toEqual([1, 7]);
  });

  it('只有开标记、没有闭标记时不能折叠', () => {
    expect(foldsOf(['// visualize {', 'const a = 1;'].join('\n'))).toEqual([]);
  });

  it('空块（开闭标记相邻）不折叠', () => {
    expect(foldsOf(['// visualize {', '// }'].join('\n'))).toEqual([]);
  });

  it('普通注释块不会被误折叠', () => {
    const text = [
      '// 这是一段说明',
      '// 第二行说明',
      '// 第三行说明',
      'const a = 1;',
    ].join('\n');
    expect(foldsOf(text)).toEqual([]);
  });

  it('函数体不会被误折叠（防止退化成 foldAll）', () => {
    const text = ['function foo() {', '  return 1;', '}'].join('\n');
    expect(foldsOf(text)).toEqual([]);
  });

  it('支持自定义前缀名，例如 // tracer {', () => {
    const text = ['// tracer {', 'const a = 1;', '// }'].join('\n');
    expect(foldsOf(text)).toEqual([1]);
  });

  it('从块中间的行查询不会重复匹配', () => {
    const state = stateOf(['// visualize {', 'const a = 1;', '// }'].join('\n'));
    // 第 2 行是块内部，不应该再报出一个折叠范围
    expect(findFoldRange(state, state.doc.line(2).from)).toBeNull();
  });

  it('行尾手写块注释标记也能识别', () => {
    const text = ['/* visualize { */', 'const a = 1;', '/* } */'].join('\n');
    expect(foldsOf(text)).toEqual([1]);
  });
});

describe('foldTracerBlocks', () => {
  it('返回折叠的块数，并跳过已折叠区域', () => {
    const state = stateOf(
      ['// visualize {', 'const a = 1;', '// }', '', '// visualize {', 'const b = 2;', '// }'].join('\n'),
    );
    const ranges: { from: number; to: number }[] = [];
    const count = foldTracerBlocks(state, (r) => ranges.push(r));
    expect(count).toBe(2);
    expect(ranges).toHaveLength(2);
    // 第二个块的起点晚于第一个块的终点
    expect(ranges[1].from).toBeGreaterThan(ranges[0].to);
  });

  it('没有块时返回 0', () => {
    const state = stateOf('const a = 1;\nconst b = 2;');
    expect(foldTracerBlocks(state, () => {})).toBe(0);
  });
});