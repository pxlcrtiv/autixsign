// General error handling utility for API responses

export class ApiError extends Error {
  public status?: number;
  public details?: any;

  constructor(message: string, status?: number, details?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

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

// Function to handle Supabase errors specifically
export const handleSupabaseError = (error: any) => {
  if (error) {
    throw new ApiError(
      error.message || 'Supabase operation failed',
      error.status,
      error
    );
  }
};