// General error handling utility for API responses

export class ApiError extends Error {
  public status?: number;
  public details?: unknown;

  constructor(message: string, status?: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

/**
 * Pull a human readable message out of an unknown thrown value.
 * Handles `Error` instances as well as plain error objects (Supabase, fetch, …).
 * Returns `undefined` when no string message is present, mirroring `error.message`.
 */
export const getErrorMessage = (error: unknown): string | undefined => {
  if (error !== null && (typeof error === 'object' || typeof error === 'function')) {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' ? message : undefined;
  }
  return undefined;
};

export const handleApiResponse = async (response: Response) => {
  const contentType = response.headers.get('content-type');
  
  let data;
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }
  
  if (!response.ok) {
    throw new ApiError(
      typeof data === 'string' ? data : (data?.message || 'API request failed'),
      response.status,
      data
    );
  }
  
  return data;
};

// Error shape returned by the Supabase JS clients (auth, rest, functions)
export interface SupabaseErrorLike {
  message?: string;
  status?: number;
}

// Function to handle Supabase errors specifically
export const handleSupabaseError = (error: SupabaseErrorLike | null | undefined) => {
  if (error) {
    throw new ApiError(
      error.message || 'Supabase operation failed',
      error.status,
      error
    );
  }
};
