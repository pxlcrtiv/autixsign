import React, { createContext, useContext, useEffect, ReactNode } from 'react';
import { 
  monitoringService, 
  trackEvent, 
  trackPageView, 
  captureUserInteraction,
  captureFormSubmission
} from '../lib/monitoring';

interface AnalyticsContextType {
  trackEvent: (name: string, properties?: Record<string, any>) => void;
  trackPageView: (pageName: string) => void;
  captureUserInteraction: (element: string, action: string, context?: any) => void;
  captureFormSubmission: (formName: string, success: boolean, context?: any) => void;
}

const AnalyticsContext = createContext<AnalyticsContextType | undefined>(undefined);

interface AnalyticsProviderProps {
  children: ReactNode;
}

export const AnalyticsProvider: React.FC<AnalyticsProviderProps> = ({ children }) => {
  // Track initial page view
  useEffect(() => {
    trackPageView(window.location.pathname);
    
    // Track route changes if using a router
    const handleRouteChange = () => {
      trackPageView(window.location.pathname);
    };

    window.addEventListener('popstate', handleRouteChange);
    
    return () => {
      window.removeEventListener('popstate', handleRouteChange);
    };
  }, []);

  return (
    <AnalyticsContext.Provider value={{
      trackEvent,
      trackPageView,
      captureUserInteraction,
      captureFormSubmission
    }}>
      {children}
    </AnalyticsContext.Provider>
  );
};

export const useAnalytics = (): AnalyticsContextType => {
  const context = useContext(AnalyticsContext);
  if (context === undefined) {
    throw new Error('useAnalytics must be used within an AnalyticsProvider');
  }
  return context;
};