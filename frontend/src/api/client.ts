import axios from 'axios';

const AUTH_STORAGE_KEY = 'pos_sicar_auth_token';

export const getStoredToken = (): string | null => localStorage.getItem(AUTH_STORAGE_KEY);
export const setStoredToken = (token: string | null): void => {
  if (token) {
    localStorage.setItem(AUTH_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }
};

export const apiClient = axios.create({
  baseURL: '/api/v1',
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const isLoginEndpoint = error?.config?.url?.includes('/auth/login');
      if (!isLoginEndpoint) {
        setStoredToken(null);
        window.dispatchEvent(new CustomEvent('pos:unauthorized'));
      }
    }
    if (error?.response?.status === 402 && error?.response?.data?.license) {
      window.dispatchEvent(
        new CustomEvent('pos:license-blocked', { detail: error.response.data.license })
      );
    }
    return Promise.reject(error);
  }
);

export const extractErrorMessage = (error: unknown, fallback = 'Ocurrió un error inesperado'): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; errors?: Record<string, string[]> } | undefined;
    if (data?.errors) {
      const firstKey = Object.keys(data.errors)[0];
      if (firstKey && data.errors[firstKey]?.[0]) {
        return data.errors[firstKey][0];
      }
    }
    if (data?.message) {
      return data.message;
    }
  }
  if (error instanceof Error) return error.message;
  return fallback;
};
