const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

interface RequestOptions extends RequestInit {
  params?: Record<string, string>;
  token?: string;
  skipAuth?: boolean;
}

export class ApiError extends Error {
  status: number;
  body: any;

  constructor(message: string, status: number, body: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export function getCookie(name: string): string | null {
  if (typeof window === 'undefined') return null;
  const nameEQ = name + "=";
  const ca = document.cookie.split(';');
  for (let i = 0; i < ca.length; i++) {
    let c = ca[i];
    while (c.charAt(0) === ' ') c = c.substring(1, c.length);
    if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length, c.length);
  }
  return null;
}

export function setCookie(name: string, value: string, days = 7): void {
  if (typeof window === 'undefined') return;
  let expires = "";
  if (days) {
    const date = new Date();
    date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
    expires = "; expires=" + date.toUTCString();
  }
  document.cookie = name + "=" + (value || "") + expires + "; path=/; SameSite=Lax";
}

export function deleteCookie(name: string): void {
  if (typeof window === 'undefined') return;
  document.cookie = name + '=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC; SameSite=Lax';
}

export async function apiFetch<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { params, skipAuth, headers: customHeaders, ...rest } = options;

  let url = `${API_BASE}${endpoint}`;
  if (params) {
    const searchParams = new URLSearchParams(params);
    url += `?${searchParams.toString()}`;
  }

  const headers = new Headers(customHeaders);
  
  if (!skipAuth) {
    const token = getCookie('wellspring_token');
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  // Set Content-Type to application/json by default unless body is FormData or CSV string
  const hasBody = rest.body !== undefined;
  const isMultipart = rest.body instanceof FormData;
  const isString = typeof rest.body === 'string';
  const isCsv = isString && (endpoint.endsWith('/import') || rest.body?.toString().startsWith('title,duration'));
  
  if (hasBody && !headers.has('Content-Type') && !isMultipart) {
    if (isCsv) {
      headers.set('Content-Type', 'text/csv');
    } else {
      headers.set('Content-Type', 'application/json');
    }
  }

  const response = await fetch(url, {
    ...rest,
    headers,
  });

  if (response.status === 401) {
    if (typeof window !== 'undefined') {
      deleteCookie('wellspring_token');
      localStorage.removeItem('wellspring_creator');
      // Redirect to login if not already there
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = `/login?expired=true&redirect=${encodeURIComponent(window.location.pathname)}`;
      }
    }
  }

  let data: any = null;
  const contentType = response.headers.get('Content-Type');
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    throw new ApiError(data?.error || 'Request failed', response.status, data);
  }

  return data as T;
}

export const api = {
  get: <T>(endpoint: string, options?: RequestOptions) => 
    apiFetch<T>(endpoint, { ...options, method: 'GET' }),
  
  post: <T>(endpoint: string, body?: any, options?: RequestOptions) => 
    apiFetch<T>(endpoint, { ...options, method: 'POST', body: typeof body === 'object' && !(body instanceof FormData) ? JSON.stringify(body) : body }),
  
  put: <T>(endpoint: string, body?: any, options?: RequestOptions) => 
    apiFetch<T>(endpoint, { ...options, method: 'PUT', body: typeof body === 'object' && !(body instanceof FormData) ? JSON.stringify(body) : body }),
  
  delete: <T>(endpoint: string, options?: RequestOptions) => 
    apiFetch<T>(endpoint, { ...options, method: 'DELETE' }),
};
