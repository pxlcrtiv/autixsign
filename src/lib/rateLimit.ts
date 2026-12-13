// Rate limiting utility for client-side protection
export interface RateLimitConfig {
  maxRequests: number;      // Max requests allowed
  windowMs: number;         // Time window in milliseconds
  message?: string;         // Message to show when rate limited
}

export interface RateLimitState {
  requests: number;
  resetTime: number;
}

class RateLimiter {
  private limits: Map<string, RateLimitState> = new Map();
  private readonly defaultConfig: RateLimitConfig = {
    maxRequests: 5,
    windowMs: 60000, // 1 minute
    message: 'Too many requests. Please try again later.'
  };

  /**
   * Check if a request is allowed based on rate limiting rules
   */
  public async isAllowed(
    key: string,
    config: RateLimitConfig = this.defaultConfig
  ): Promise<{ allowed: boolean; resetTime?: number; message?: string }> {
    const now = Date.now();
    const state = this.limits.get(key);

    // If no existing state, create a new one
    if (!state) {
      this.limits.set(key, {
        requests: 1,
        resetTime: now + config.windowMs
      });
      return { allowed: true };
    }

    // If the window has expired, reset the counter
    if (now > state.resetTime) {
      this.limits.set(key, {
        requests: 1,
        resetTime: now + config.windowMs
      });
      return { allowed: true };
    }

    // If we're still in the window, check if we've hit the limit
    if (state.requests >= config.maxRequests) {
      return {
        allowed: false,
        resetTime: state.resetTime,
        message: config.message
      };
    }

    // Increment the request count
    this.limits.set(key, {
      requests: state.requests + 1,
      resetTime: state.resetTime
    });

    return { allowed: true };
  }

  /**
   * Execute a function with rate limiting applied
   */
  public async executeWithRateLimit<T>(
    key: string,
    fn: () => Promise<T>,
    config: RateLimitConfig = this.defaultConfig
  ): Promise<T> {
    const check = await this.isAllowed(key, config);

    if (!check.allowed) {
      throw new Error(check.message || 'Rate limit exceeded');
    }

    return fn();
  }

  /**
   * Manual reset of rate limit for a specific key
   */
  public reset(key: string): void {
    this.limits.delete(key);
  }
}

// Create a singleton instance
export const rateLimiter = new RateLimiter();

// Helper functions for common use cases
export const apiRateLimiter = {
  // For API calls
  check: (endpoint: string) => rateLimiter.isAllowed(`api:${endpoint}`, {
    maxRequests: 10,
    windowMs: 60000, // 10 requests per minute per endpoint
    message: 'Too many requests to this API endpoint. Please wait a minute.'
  }),

  execute: async <T>(endpoint: string, fn: () => Promise<T>): Promise<T> => {
    return rateLimiter.executeWithRateLimit(`api:${endpoint}`, fn, {
      maxRequests: 10,
      windowMs: 60000,
      message: 'Too many requests to this API endpoint. Please wait a minute.'
    });
  }
};

export const formRateLimiter = {
  // For form submissions
  check: (formName: string) => rateLimiter.isAllowed(`form:${formName}`, {
    maxRequests: 3,
    windowMs: 300000, // 3 requests per 5 minutes per form
    message: 'Too many form submissions. Please wait before trying again.'
  }),

  execute: async <T>(formName: string, fn: () => Promise<T>): Promise<T> => {
    return rateLimiter.executeWithRateLimit(`form:${formName}`, fn, {
      maxRequests: 3,
      windowMs: 300000,
      message: 'Too many form submissions. Please wait before trying again.'
    });
  }
};

export const uiActionRateLimiter = {
  // For UI interactions (button clicks, etc.)
  check: (action: string) => rateLimiter.isAllowed(`ui:${action}`, {
    maxRequests: 20,
    windowMs: 60000, // 20 interactions per minute per action
    message: 'Too many interactions. Please slow down.'
  }),

  execute: async <T>(action: string, fn: () => Promise<T>): Promise<T> => {
    return rateLimiter.executeWithRateLimit(`ui:${action}`, fn, {
      maxRequests: 20,
      windowMs: 60000,
      message: 'Too many interactions. Please slow down.'
    });
  }
};

// Cleanup function to remove old entries periodically
export const startRateLimitCleanup = () => {
  // Clean up expired rate limits every 5 minutes
  setInterval(() => {
    const now = Date.now();
    for (const [key, state] of rateLimiter['limits'].entries()) {
      if (now > state.resetTime) {
        rateLimiter['limits'].delete(key);
      }
    }
  }, 5 * 60 * 1000); // 5 minutes
};

// Start the cleanup process
startRateLimitCleanup();