/**
 * 可视化命令协议
 *
 * 设计来源：algorithm-visualizer/tracers.js 的 Commander（MIT）。
 * 核心不变式：
 *  1. 用户代码里的 tracer 不画图，只把每次方法调用记录成一条 Command；
 *  2. Command 的 args 必须是可结构化克隆的纯数据；
 *  3. `key === null && method === 'delay'` 是唯一的帧分隔符。
 */

/** 对象 key：tracer / layout 实例的随机 id。null 表示「全局命令」。 */
export type CommandKey = string | null;

/**
 * 可安全序列化的参数值。
 * 刻意收窄类型：拒绝函数、DOM、循环引用等无法跨 Worker/存档的内容。
 */
export type ArgValue =
  | string
  | number
  | boolean
  | null
  | ArgValue[]
  | { [key: string]: ArgValue };

export interface Command {
  readonly key: CommandKey;
  readonly method: string;
  readonly args: readonly ArgValue[];
}

/**
 * 一帧。
 * - lineNumber：该帧对应的用户代码行号（0-based），用于编辑器高亮；未知则 undefined。
 * - commands：本帧内累积的命令（不含帧分隔符本身）。
 */
export interface Chunk {
  readonly lineNumber: number | undefined;
  readonly commands: readonly Command[];
}

/** 一次执行产出的完整追踪结果。 */
export interface Trace {
  readonly commands: readonly Command[];
}

/** 帧分隔命令的判定。 */
export const isDelayCommand = (command: Command): boolean =>
  command.key === null && command.method === 'delay';

export const DELAY_METHOD = 'delay';
export const SET_ROOT_METHOD = 'setRoot';
export const DESTROY_METHOD = 'destroy';