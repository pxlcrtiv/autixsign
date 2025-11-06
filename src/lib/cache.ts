// Caching utilities for production
import { QueryKey, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { logger } from './logger';

export interface CacheConfig {
  staleTime?: number; // ms - how long data is considered fresh
  cacheTime?: number; // ms - how long data is kept in cache
  enabled?: boolean;  // whether to enable the query
}

// Enhanced caching with proper error handling
export const useCachedQuery = <T>(
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  config?: CacheConfig
) => {
  return useQuery<T, Error>({
    queryKey,
    queryFn,
    staleTime: config?.staleTime || 5 * 60 * 1000, // 5 minutes default
    cacheTime: config?.cacheTime || 10 * 60 * 1000, // 10 minutes default
    enabled: config?.enabled !== false, // defaults to true
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000), // exponential backoff
    onError: (error) => {
      logger.error(`Query failed for key: ${String(queryKey)}`, error);
    },
  });
};

// Preconfigured cache settings for different data types
export const cachePresets = {
  // User data - cache for longer periods
  user: {
    staleTime: 10 * 60 * 1000,  // 10 minutes
    cacheTime: 15 * 60 * 1000,  // 15 minutes
  } as CacheConfig,
  
  // Document data - moderate cache time
  document: {
    staleTime: 2 * 60 * 1000,   // 2 minutes
    cacheTime: 5 * 60 * 1000,   // 5 minutes
  } as CacheConfig,
  
  // Signature requests - shorter cache time due to frequent status changes
  signatureRequest: {
    staleTime: 60 * 1000,       // 1 minute
    cacheTime: 3 * 60 * 1000,   // 3 minutes
  } as CacheConfig,
  
  // Static data like templates - can be cached longer
  template: {
    staleTime: 15 * 60 * 1000,  // 15 minutes
    cacheTime: 20 * 60 * 1000,  // 20 minutes
  } as CacheConfig,
  
  // Analytics data - can cache for longer as it's mostly historical
  analytics: {
    staleTime: 30 * 60 * 1000,  // 30 minutes
    cacheTime: 60 * 60 * 1000,  // 1 hour
  } as CacheConfig,
};

// Cache invalidation helper
export const useInvalidateCache = () => {
  const queryClient = useQueryClient();
  
  const invalidateQueries = async (queryKey: QueryKey) => {
    try {
      await queryClient.invalidateQueries({ queryKey });
    } catch (error) {
      logger.error(`Failed to invalidate cache for key: ${String(queryKey)}`, error);
    }
  };
  
  const invalidateUserQueries = async () => {
    await invalidateQueries(['user']);
    await invalidateQueries(['profile']);
    await invalidateQueries(['dashboard']);
  };
  
  const invalidateDocumentQueries = async () => {
    await invalidateQueries(['documents']);
    await invalidateQueries(['document']);
  };
  
  const invalidateSignatureQueries = async () => {
    await invalidateQueries(['signature-requests']);
    await invalidateQueries(['signature-request']);
    await invalidateQueries(['signatures']);
  };
  
  return {
    invalidateQueries,
    invalidateUserQueries,
    invalidateDocumentQueries,
    invalidateSignatureQueries,
  };
};

// Cache prefetching for better performance
export const prefetchQuery = async <T>(
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  config?: CacheConfig
) => {
  const queryClient = new QueryClient();
  
  try {
    await queryClient.prefetchQuery({
      queryKey,
      queryFn,
      staleTime: config?.staleTime || 5 * 60 * 1000,
      cacheTime: config?.cacheTime || 10 * 60 * 1000,
    });
  } catch (error) {
    logger.error(`Failed to prefetch query: ${String(queryKey)}`, error);
  } finally {
    queryClient.clear();
  }
};