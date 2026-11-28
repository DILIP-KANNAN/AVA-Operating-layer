/**
 * AVA — Logger utility
 * Structured logging with tags and levels. All logs are local only.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

// Set minimum log level — bump to 'info' for production builds
const MIN_LEVEL: LogLevel = __DEV__ ? 'debug' : 'info';

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVEL_ORDER[level] >= LOG_LEVEL_ORDER[MIN_LEVEL];
}

function formatMessage(level: LogLevel, tag: string, message: string): string {
  const ts = new Date().toISOString().slice(11, 23); // HH:MM:SS.mmm
  return `[${ts}][AVA][${tag}][${level.toUpperCase()}] ${message}`;
}

export const logger = {
  debug: (tag: string, message: string, data?: unknown) => {
    if (!shouldLog('debug')) return;
    console.debug(formatMessage('debug', tag, message), data ?? '');
  },
  info: (tag: string, message: string, data?: unknown) => {
    if (!shouldLog('info')) return;
    console.info(formatMessage('info', tag, message), data ?? '');
  },
  warn: (tag: string, message: string, data?: unknown) => {
    if (!shouldLog('warn')) return;
    console.warn(formatMessage('warn', tag, message), data ?? '');
  },
  error: (tag: string, message: string, data?: unknown) => {
    if (!shouldLog('error')) return;
    console.error(formatMessage('error', tag, message), data ?? '');
  },
};
