type Level = 'debug' | 'info' | 'warn' | 'error';
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const current = (process.env.LOG_LEVEL as Level | undefined) ?? 'info';
const threshold = order[current] ?? order.info;

function out(level: Level, scope: string, args: unknown[]): void {
  if (order[level] < threshold) return;
  const ts = new Date().toISOString();
  const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  fn(`${ts} ${level.toUpperCase().padEnd(5)} [${scope}]`, ...args);
}

export function createLogger(scope: string) {
  return {
    debug: (...a: unknown[]) => out('debug', scope, a),
    info: (...a: unknown[]) => out('info', scope, a),
    warn: (...a: unknown[]) => out('warn', scope, a),
    error: (...a: unknown[]) => out('error', scope, a),
  };
}
export type Logger = ReturnType<typeof createLogger>;
