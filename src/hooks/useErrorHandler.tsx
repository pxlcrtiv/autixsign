import { useState, useEffect } from 'react';

interface ApiError {
  message: string;
  status?: number;
  details?: unknown;
}

// Errors that reach us from the network are plain objects rather than Error instances.
interface ErrorLikeObject {
  message?: unknown;
  error?: unknown;
  status?: unknown;
  details?: unknown;
}

// Mirrors `message || error || fallback` while always producing a string.
const asMessage = (...candidates: unknown[]): string => {
  for (const candidate of candidates) {
    if (candidate) {
      return typeof candidate === 'string' ? candidate : String(candidate);
    }
  }
  return 'An unknown error occurred';
};

export const useErrorHandler = () => {
  const [error, setError] = useState<ApiError | null>(null);
  const [isErrorVisible, setIsErrorVisible] = useState(false);

  const handleError = (err: unknown) => {
    let errorObj: ApiError;

    if (err instanceof Error) {
      errorObj = {
        message: err.message || 'An unknown error occurred',
      };
    } else if (typeof err === 'object' && err !== null) {
      const errorObject = err as ErrorLikeObject;
      errorObj = {
        message: asMessage(errorObject.message, errorObject.error),
        status: typeof errorObject.status === 'number' ? errorObject.status : undefined,
        details: errorObject.details || err,
      };
    } else {
      errorObj = {
        message: String(err) || 'An unknown error occurred',
      };
    }

    setError(errorObj);
    setIsErrorVisible(true);
  };

  const clearError = () => {
    setError(null);
    setIsErrorVisible(false);
  };

  // Auto-hide error after 5 seconds
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    if (isErrorVisible) {
      timeoutId = setTimeout(() => {
        setIsErrorVisible(false);
      }, 5000);
    }
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isErrorVisible]);

  return {
    error,
    isErrorVisible,
    setError: handleError,
    clearError,
    ErrorDisplay: () => {
      if (!isErrorVisible || !error) return null;
      return (
        <div className="fixed top-4 right-4 bg-red-500 text-white p-4 rounded-md shadow-lg z-50 max-w-sm">
          <div className="flex justify-between items-start">
            <div>
              <h3 className="font-bold">Error</h3>
              <p>{error.message}</p>
            </div>
            <button 
              onClick={clearError}
              className="ml-4 text-white hover:text-gray-200 focus:outline-none"
            >
              &times;
            </button>
          </div>
        </div>
      );
    }
  };
};