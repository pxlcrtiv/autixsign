// Monitoring and analytics utility for production
import { logger } from './logger';

export interface AnalyticsEvent {
  eventName: string;
  userId?: string;
  timestamp: string;
  properties?: Record<string, unknown>;
  page?: string;
  userAgent?: string;
}

export interface PerformanceMetrics {
  pageLoadTime: number;
  apiResponseTime: number;
  componentRenderTime: number;
  memoryUsage?: number;
  networkStatus: 'online' | 'offline' | 'slow';
}

class MonitoringService {
  private static instance: MonitoringService;
  private analyticsEndpoint: string | null = null;
  private isProduction: boolean;
  private userId: string | null = null;

  private constructor() {
    this.isProduction = import.meta.env.PROD === true;
    this.analyticsEndpoint = import.meta.env.VITE_ANALYTICS_ENDPOINT || null;
  }

  public static getInstance(): MonitoringService {
    if (!MonitoringService.instance) {
      MonitoringService.instance = new MonitoringService();
    }
    return MonitoringService.instance;
  }

  public setUserId(userId: string): void {
    this.userId = userId;
  }

  public trackEvent(event: Omit<AnalyticsEvent, 'timestamp'>): void {
    if (!this.isProduction) {
      // In development, just log the event
      logger.info(`Analytics event: ${event.eventName}`, {
        userId: event.userId || this.userId,
        properties: event.properties,
        page: event.page
      });
      return;
    }

    // In production, send to analytics service
    const analyticsEvent: AnalyticsEvent = {
      ...event,
      timestamp: new Date().toISOString(),
      userId: event.userId || this.userId || undefined,
      userAgent: navigator.userAgent,
      page: event.page || window.location.pathname
    };

    // Send analytics event (fire and forget)
    if (this.analyticsEndpoint) {
      fetch(this.analyticsEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(analyticsEvent),
      }).catch((error) => {
        logger.error('Failed to send analytics event', error);
      });
    } else {
      // Fallback logging if no endpoint is configured
      console.log('Analytics event (no endpoint):', analyticsEvent);
    }
  }

  public trackPageView(pageName: string): void {
    this.trackEvent({
      eventName: 'page_view',
      properties: {
        page: pageName,
        referrer: document.referrer,
      },
    });
  }

  public trackError(error: Error, context?: unknown): void {
    logger.error(`Tracked error: ${error.message}`, error, context);

    this.trackEvent({
      eventName: 'error',
      properties: {
        message: error.message,
        stack: error.stack,
        context,
        location: window.location.href,
      },
    });
  }

  public measurePerformance(metricName: string, value: number, context?: unknown): void {
    logger.info(`Performance metric: ${metricName}`, {
      value,
      context,
      timestamp: new Date().toISOString()
    });

    // Track in analytics too
    this.trackEvent({
      eventName: 'performance_metric',
      properties: {
        metricName,
        value,
        context,
      },
    });
  }

  public capturePerformanceMetrics(): PerformanceMetrics {
    const metrics: PerformanceMetrics = {
      pageLoadTime: 0,
      apiResponseTime: 0,
      componentRenderTime: 0,
      networkStatus: navigator.onLine ? 'online' : 'offline'
    };

    // Calculate page load time using Navigation Timing API
    if (performance && performance.timing) {
      const timing = performance.timing;
      metrics.pageLoadTime = timing.loadEventEnd - timing.navigationStart;
      
      // Check if connection is slow
      const connection = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
      if (connection && connection.effectiveType && 
          (connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g')) {
        metrics.networkStatus = 'slow';
      }
    }

    return metrics;
  }

  public startPerformanceTimer(name: string): () => number {
    const start = performance.now();
    
    return () => {
      const duration = performance.now() - start;
      this.measurePerformance(name, duration);
      return duration;
    };
  }

  public captureUserInteraction(element: string, action: string, context?: unknown): void {
    this.trackEvent({
      eventName: 'user_interaction',
      properties: {
        element,
        action,
        context,
      },
    });
  }

  public captureFormSubmission(formName: string, success: boolean, context?: unknown): void {
    this.trackEvent({
      eventName: success ? 'form_submission_success' : 'form_submission_error',
      properties: {
        formName,
        success,
        context,
      },
    });
  }
}

export const monitoringService = MonitoringService.getInstance();

// Auto-track common events.
// Guarded so listeners are registered at most once per realm — without this,
// every HMR re-import (or duplicate module instance) would stack duplicate
// 'error'/'unhandledrejection' listeners and double-fire error metrics.
let globalListenersRegistered = false;

export function registerMonitoringListeners(): void {
  if (typeof window === 'undefined' || globalListenersRegistered) return;
  globalListenersRegistered = true;

  // Page-load timestamp stored on window for the visibility handler below
  const pageLoadWindow = window as Window & { _pageLoadTime?: number };

  // Track page views
  monitoringService.trackPageView(window.location.pathname);

  // Track unhandled errors
  window.addEventListener('error', (event) => {
    monitoringService.trackError(event.error, {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  });

  // Track unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    monitoringService.trackError(
      event.reason instanceof Error ? event.reason : new Error(String(event.reason)),
      { type: 'unhandled_promise_rejection' }
    );
  });

  // Track page visibility changes
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      monitoringService.trackEvent({
        eventName: 'page_exit',
        properties: {
          duration: Math.round((Date.now() - pageLoadWindow._pageLoadTime!) / 1000),
          page: window.location.pathname,
        },
      });
    } else {
      pageLoadWindow._pageLoadTime = Date.now();
      monitoringService.trackEvent({
        eventName: 'page_focus',
        properties: {
          page: window.location.pathname,
        },
      });
    }
  });

  // Initialize page load time tracking
  pageLoadWindow._pageLoadTime = Date.now();
}

if (typeof window !== 'undefined') {
  registerMonitoringListeners();
}

// Export convenient tracking functions
export const trackEvent = (name: string, properties?: Record<string, unknown>) => 
  monitoringService.trackEvent({ eventName: name, properties });

export const trackPageView = (pageName: string) => 
  monitoringService.trackPageView(pageName);

export const trackError = (error: Error, context?: unknown) => 
  monitoringService.trackError(error, context);

export const capturePerformanceMetrics = () => 
  monitoringService.capturePerformanceMetrics();

export const measurePerformance = (metricName: string, value: number, context?: unknown) =>
  monitoringService.measurePerformance(metricName, value, context);

export const startPerformanceTimer = (name: string) =>
  monitoringService.startPerformanceTimer(name);

export const captureUserInteraction = (element: string, action: string, context?: unknown) =>
  monitoringService.captureUserInteraction(element, action, context);

export const captureFormSubmission = (formName: string, success: boolean, context?: unknown) =>
  monitoringService.captureFormSubmission(formName, success, context);