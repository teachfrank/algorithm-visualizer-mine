import { foldService } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';

/**
 * tracer 代码块自动折叠（M3-1）。
 *
 * 原项目的约定是把 tracer 声明藏在注释块里：
 *
 * ```ts
 * // visualize {
 * let tracer = new Array1DTracer('数组');
 * Layout.setRoot(new VerticalLayout([tracer]));
 * // }
 * ```
 *
 * 这里支持两种标记写法（行首 `//` 或块注释均可）：
 * ```ts
 * // visualize {        ← 中间是真实代码，注释只是标记
 * let tracer = new Array1DTracer('数组');
 * // }                 ← 闭标记
 * ```
 * 也接受单行块注释作为标记，判定见下方 OPEN_RE / CLOSE_RE。
 *
 * 折叠范围从「开标记所在行的行尾」到「闭标记所在行的行尾」，
 * 这样折叠后仍能看到 `// visualize {` 这一行的内容。
 */

/** 开标记：允许任意前缀文字，但必须以 `{` 结尾。 */
const OPEN_RE = /^\s*(?:\/\/|\/\*)\s*[\w-]*\s*\{\s*(?:\*\/)?\s*$/;
/** 闭标记：允许任意前缀文字，但必须以 `}` 结尾。 */
const CLOSE_RE = /^\s*(?:\/\/|\/\*)\s*[\w-]*\s*\}\s*(?:\*\/)?\s*$/;

export type FoldRange = { from: number; to: number };

/**
 * 计算某一行的折叠范围；不可折叠返回 null。
 *
 * 单独导出、不依赖 EditorView，方便单元测试（见 fold.spec.ts）。
 */
export const findFoldRange = (state: EditorState, lineStart: number): FoldRange | null => {
  const doc = state.doc;
  const lineNumber = doc.lineAt(lineStart).number;
  // 只有「行首」才作为折叠起点，避免同一块被多次匹配
  if (lineStart !== doc.line(lineNumber).from) return null;

  const openText = doc.line(lineNumber).text;
  if (!OPEN_RE.test(openText)) return null;

  const openLine = doc.line(lineNumber);

  // 向下寻找匹配的闭标记（不支持嵌套：样板块不会嵌套）
  for (let n = lineNumber + 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    if (!CLOSE_RE.test(line.text)) continue;
    // 空块（开标记下一行就是闭标记）不折叠，折了也没意义
    if (line.number === lineNumber + 1) return null;
    return { from: openLine.to, to: line.to };
  }
  return null;
};

/** 注入编辑器的折叠扩展。 */
export const tracerFoldExtension: Extension = foldService.of((state, lineStart) =>
  findFoldRange(state, lineStart),
);

/**
 * 打开文档后自动折叠所有 tracer 块。
 *
 * 不用 `foldAll`（会把普通函数体也折掉），而是只折我们识别出的块。
 * 逐块折叠，避免位置偏移问题：每折一次都重新计算。
 */
export const foldTracerBlocks = (
  state: EditorState,
  fold: (range: { from: number; to: number }) => void,
): number => {
  let folded = 0;
  let lineNo = 1;
  while (lineNo <= state.doc.lines) {
    const range = findFoldRange(state, state.doc.line(lineNo).from);
    if (range) {
      fold(range);
      folded++;
      // 跳过已折叠区域内的行
      lineNo = state.doc.lineAt(range.to).number + 1;
    } else {
      lineNo++;
    }
  }
  return folded;
};