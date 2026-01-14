import { useState, useEffect } from 'react';

interface ApiError {
  message: string;
  status?: number;
  details?: any;
}

export const useErrorHandler = () => {
  const [error, setError] = useState<ApiError | null>(null);
  const [isErrorVisible, setIsErrorVisible] = useState(false);

  const handleError = (err: any) => {
    let errorObj: ApiError;

    if (err instanceof Error) {
      errorObj = {
        message: err.message || 'An unknown error occurred',
      };
    } else if (typeof err === 'object' && err !== null) {
      errorObj = {
        message: err.message || err.error || 'An unknown error occurred',
        status: err.status,
        details: err.details || err,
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