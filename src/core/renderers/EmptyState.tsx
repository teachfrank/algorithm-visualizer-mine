import { algorithms } from '@/data/catalog';

/**
 * 空状态引导（M6-2）。
 *
 * 首次进入、或构建失败后画布为空时显示。
 * 目标：让第一次打开的人知道**下一步该做什么**，而不是对着一句提示发呆。
 */
export function EmptyState({ onLoadExample }: { onLoadExample?: (id: string) => void }) {
  // 只列前几个示例作为"快速开始"入口
  const featured = algorithms.slice(0, 3);

  return (
    <div className="canvas canvas--empty">
      <div className="empty">
        <div className="empty__icon" aria-hidden="true">
          ▦
        </div>
        <h2 className="empty__title">还没有可视化结果</h2>
        <p className="empty__lead">
          点上方 <kbd>▶ Build</kbd> 运行代码，或者按 <kbd>Ctrl</kbd> + <kbd>Enter</kbd>。
        </p>

        <ol className="empty__steps">
          <li>
            <span className="empty__step-no">1</span>
            <span>
              在右边写算法，用 <code>new Array1DTracer()</code> 之类的 tracer 记录状态
            </span>
          </li>
          <li>
            <span className="empty__step-no">2</span>
            <span>
              在想暂停的地方调用 <code>Tracer.delay()</code>，每一帧就是一次 delay
            </span>
          </li>
          <li>
            <span className="empty__step-no">3</span>
            <span>
              Build 之后用播放器或 <kbd>空格</kbd> 逐帧查看
            </span>
          </li>
        </ol>

        {featured.length > 0 && onLoadExample && (
          <div className="empty__examples">
            <span className="empty__examples-label">或者从示例开始：</span>
            <div className="empty__example-buttons">
              {featured.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="empty__example-btn"
                  onClick={() => onLoadExample(entry.id)}
                >
                  {entry.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <details className="empty__shortcuts">
          <summary>快捷键</summary>
          <dl>
            <dt>
              <kbd>Ctrl</kbd> + <kbd>Enter</kbd>
            </dt>
            <dd>构建并运行</dd>
            <dt>
              <kbd>空格</kbd>
            </dt>
            <dd>播放 / 暂停</dd>
            <dt>
              <kbd>←</kbd> <kbd>→</kbd>
            </dt>
            <dd>上一帧 / 下一帧</dd>
            <dt>
              <kbd>Ctrl</kbd> + <kbd>F</kbd>
            </dt>
            <dd>在代码里搜索</dd>
          </dl>
        </details>
      </div>
    </div>
  );
}