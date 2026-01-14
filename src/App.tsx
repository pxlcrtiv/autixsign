import React, { Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { AnalyticsProvider } from "@/contexts/AnalyticsContext";
import LoadingSpinner from "@/components/LoadingSpinner";

// Dynamically import pages for code splitting
const Index = React.lazy(() => import("./pages/Index"));
const Dashboard = React.lazy(() => import("./pages/Dashboard"));
const Upload = React.lazy(() => import("./pages/Upload"));
const Auth = React.lazy(() => import("./pages/Auth"));
const AdminDashboard = React.lazy(() => import("./pages/AdminDashboard"));
const NotFound = React.lazy(() => import("./pages/NotFound"));
const SendDocument = React.lazy(() => import("./pages/SendDocument"));
const SigningPage = React.lazy(() => import("./pages/SigningPage"));
const Templates = React.lazy(() => import("./pages/Templates"));
const Billing = React.lazy(() => import("./pages/Billing"));
const SubscriptionManagement = React.lazy(() => import("./pages/SubscriptionManagement"));
import ProtectedRoute from "./components/ProtectedRoute";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Default cache time: 5 minutes (300,000 ms)
      cacheTime: 5 * 60 * 1000,
      // Default stale time: 1 minute (60,000 ms)
      staleTime: 1 * 60 * 1000,
      // Retry failed queries 2 times before showing error
      retry: 2,
      // Don't refetch on window focus for most queries
      refetchOnWindowFocus: false,
      // Don't refetch on reconnect
      refetchOnReconnect: false,
      // Don't refetch on mount for cached data
      refetchOnMount: false,
    },
    mutations: {
      // Retry failed mutations once
      retry: 1,
    }
  }
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <AnalyticsProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={
                <Suspense fallback={<LoadingSpinner />}>
                  <Index />
                </Suspense>
              } />
              <Route path="/auth" element={
                <Suspense fallback={<LoadingSpinner />}>
                  <Auth />
                </Suspense>
              } />
              <Route path="/login" element={
                <Suspense fallback={<LoadingSpinner />}>
                  <Auth />
                </Suspense>
              } />
              <Route 
                path="/dashboard" 
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <ProtectedRoute>
                      <Dashboard />
                    </ProtectedRoute>
                  </Suspense>
                } 
              />
              <Route 
                path="/upload" 
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <ProtectedRoute>
                      <Upload />
                    </ProtectedRoute>
                  </Suspense>
                } 
              />
              <Route 
                path="/admin" 
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <ProtectedRoute adminOnly>
                      <AdminDashboard />
                    </ProtectedRoute>
                  </Suspense>
                } 
              />
              <Route 
                path="/send" 
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <ProtectedRoute>
                      <SendDocument />
                    </ProtectedRoute>
                  </Suspense>
                } 
              />
              <Route 
                path="/templates" 
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <ProtectedRoute>
                      <Templates />
                    </ProtectedRoute>
                  </Suspense>
                } 
              />
              <Route 
                path="/billing" 
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <ProtectedRoute>
                      <Billing />
                    </ProtectedRoute>
                  </Suspense>
                } 
              />
              <Route 
                path="/subscription" 
                element={
                  <Suspense fallback={<LoadingSpinner />}>
                    <ProtectedRoute>
                      <SubscriptionManagement />
                    </ProtectedRoute>
                  </Suspense>
                } 
              />
              <Route path="/sign/:token" element={
                <Suspense fallback={<LoadingSpinner />}>
                  <SigningPage />
                </Suspense>
              } />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={
                <Suspense fallback={<LoadingSpinner />}>
                  <NotFound />
                </Suspense>
              } />
            </Routes>
          </BrowserRouter>
        </TooltipProvider>
      </AnalyticsProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
