import apiClient from './api';

export const urlService = {
  async create({ original_url, custom_alias, title, expires_at, is_public = true }) {
    const payload = {
      original_url,
      custom_alias: custom_alias?.trim() || null,
      title: title?.trim() || null,
      expires_at: expires_at || null,
      is_public,
    };
    const response = await apiClient.post('/api/v1/urls', payload);
    return response.data;
  },

  async list({ page = 1, size = 50 } = {}) {
    const response = await apiClient.get('/api/v1/urls', {
      params: { page, size },
    });
    return response.data; // { items, total, page, size, pages }
  },

  async getById(urlId) {
    const response = await apiClient.get(`/api/v1/urls/${urlId}`);
    return response.data;
  },

  async update(urlId, updateData) {
    // Only fields allowed by backend: title, expires_at, is_active, is_public
    const payload = {};
    if ('title' in updateData) payload.title = updateData.title || null;
    if ('expires_at' in updateData) payload.expires_at = updateData.expires_at || null;
    if ('is_active' in updateData) payload.is_active = updateData.is_active;
    if ('is_public' in updateData) payload.is_public = updateData.is_public;

    const response = await apiClient.patch(`/api/v1/urls/${urlId}`, payload);
    return response.data;
  },

  async delete(urlId) {
    const response = await apiClient.delete(`/api/v1/urls/${urlId}`);
    return response.data;
  },
};
