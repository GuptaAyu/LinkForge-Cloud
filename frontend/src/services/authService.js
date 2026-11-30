import apiClient from './api';

export const authService = {
  async register({ email, password, full_name }) {
    const response = await apiClient.post('/api/v1/auth/register', {
      email,
      password,
      full_name: full_name || null,
    });
    return response.data;
  },

  async login({ email, password }) {
    const response = await apiClient.post('/api/v1/auth/login', {
      email,
      password,
    });
    // Response schema: { access_token, refresh_token, token_type, expires_in }
    if (response.data?.access_token) {
      localStorage.setItem('access_token', response.data.access_token);
      if (response.data.refresh_token) {
        localStorage.setItem('refresh_token', response.data.refresh_token);
      }
    }
    return response.data;
  },

  async getMe() {
    const response = await apiClient.get('/api/v1/auth/me');
    return response.data;
  },

  async logout() {
    const refreshToken = localStorage.getItem('refresh_token');
    try {
      if (refreshToken) {
        await apiClient.post('/api/v1/auth/logout', { refresh_token: refreshToken });
      }
    } catch {
      // Ignore logout backend failure and clear client storage anyway
    } finally {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      localStorage.removeItem('user');
    }
  },
};
