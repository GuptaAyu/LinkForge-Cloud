import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request Interceptor: Attach Access Token
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Uniform Error Handling & 401/429 Handling
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      const { status, data } = error.response;

      if (status === 401) {
        localStorage.removeItem('access_token');
        localStorage.removeItem('user');
        // Do not force hard reload if already on auth pages
        if (!window.location.pathname.includes('/login') && !window.location.pathname.includes('/register')) {
          window.location.href = '/login';
        }
      }

      if (status === 429) {
        error.customMessage = 'Too many requests. Please try again later.';
      } else {
        error.customMessage = data?.message || data?.detail || 'An unexpected error occurred.';
      }
    } else if (error.request) {
      error.customMessage = 'Network error: Cannot reach the backend server. Please make sure FastAPI is running.';
    } else {
      error.customMessage = error.message;
    }
    return Promise.reject(error);
  }
);

export default apiClient;
