// Production-ready logging utility

type LogContext = unknown;

interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  context?: LogContext;
  userId?: string;
  sessionId?: string;
}

// Minimal shape of anything that can be logged as an error.
interface ErrorLike {
  stack?: unknown;
  code?: unknown;
}

const asErrorLike = (value: unknown): ErrorLike | undefined =>
  value !== null && (typeof value === 'object' || typeof value === 'function')
    ? (value as ErrorLike)
    : undefined;

class Logger {
  private static instance: Logger;
  private isProduction: boolean;
  
  private constructor() {
    this.isProduction = import.meta.env.PROD === true;
  }
  
  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }
  
  private formatLog(entry: LogEntry): string {
    return JSON.stringify({
      timestamp: entry.timestamp,
      level: entry.level,
      message: entry.message,
      context: entry.context,
      userId: entry.userId,
      sessionId: entry.sessionId,
      environment: import.meta.env.MODE || 'unknown'
    });
  }
  
  private log(level: LogEntry['level'], message: string, context?: LogContext): void {
    const logEntry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      context
    };
    
    // In production, we might want to send logs to a service
    // For now, we'll log to console but with additional context
    if (this.isProduction) {
      // In a real production app, you would send logs to a service like Sentry, LogRocket, etc.
      console.log(this.formatLog(logEntry));
    } else {
      // In development, use regular console logging with colors
      switch (level) {
        case 'error':
          console.error(`[ERROR] ${message}`, context);
          break;
        case 'warn':
          console.warn(`[WARN] ${message}`, context);
          break;
        case 'info':
          console.info(`[INFO] ${message}`, context);
          break;
        case 'debug':
          if (import.meta.env.VITE_APP_DEBUG === 'true') {
            console.debug(`[DEBUG] ${message}`, context);
          }
          break;
      }
    }
  }
  
  debug(message: string, context?: LogContext): void {
    this.log('debug', message, context);
  }
  
  info(message: string, context?: LogContext): void {
    this.log('info', message, context);
  }
  
  warn(message: string, context?: LogContext): void {
    this.log('warn', message, context);
  }
  
  error(message: string, error?: unknown, context?: LogContext): void {
    const errorLike = asErrorLike(error);
    const contextWithStack = {
      // Cast keeps the runtime spread identical for any logged value.
      ...(context as Record<string, unknown> | undefined),
      ...(errorLike && errorLike.stack ? { stack: errorLike.stack } : {}),
      ...(errorLike && errorLike.code ? { code: errorLike.code } : {}),
    };
    
    this.log('error', message, contextWithStack);
  }
}

export const logger = Logger.getInstance();

// Additional logging utilities
export const logError = (error: Error, context?: LogContext) => {
  logger.error(error.message, error, context);
};

export const logEvent = (event: string, data?: LogContext) => {
  logger.info(event, data);
};
