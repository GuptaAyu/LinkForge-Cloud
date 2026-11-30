import apiClient from './api';

export const analyticsService = {
  async getSummary(shortCode, days = 30) {
    if (!shortCode) return null;
    const response = await apiClient.get(`/api/v1/analytics/${encodeURIComponent(shortCode)}/summary`, {
      params: { days },
    });
    return response.data;
  },
};
