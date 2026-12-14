import type { Command } from '@/core/protocol/types';

/** 用户可编辑的源码语言。 */
export type SourceLanguage = 'ts' | 'js' | 'tsx' | 'jsx' | 'cpp' | 'java';

export type ExecutionErrorKind =
  | 'compile'
  | 'runtime'
  | 'timeout'
  | 'cancelled'
  | 'unsupported'
  | 'protocol';

export class ExecutionError extends Error {
  readonly kind: ExecutionErrorKind;
  readonly line: number | undefined;
  readonly column: number | undefined;

  constructor(
    kind: ExecutionErrorKind,
    message: string,
    location: { line?: number; column?: number } = {},
  ) {
    super(message);
    this.name = 'ExecutionError';
    this.kind = kind;
    this.line = location.line;
    this.column = location.column;
  }
}

/** 执行阶段，用于给用户展示进度。 */
export type ExecutePhase = 'compiling' | 'running';

export interface ExecuteOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  /** 阶段变化回调（编译 → 执行）。 */
  onPhase?: (phase: ExecutePhase) => void;
}

export interface ExecuteResult {
  commands: Command[];
}

/**
 * 执行器接口：把源码变成命令流。
 * 浏览器内 JS 执行器只是其中一种实现；将来可以接本地/远程的 C++、Java 执行器。
 */
export interface Executor {
  readonly id: string;
  readonly label: string;
  readonly languages: readonly SourceLanguage[];
  supports(language: SourceLanguage): boolean;
  execute(code: string, language: SourceLanguage, options?: ExecuteOptions): Promise<ExecuteResult>;
}