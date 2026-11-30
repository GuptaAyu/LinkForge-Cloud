import apiClient from './api';

export const qrService = {
  async getQRCodeBlob(shortCode) {
    const response = await apiClient.get(`/api/v1/qr/${encodeURIComponent(shortCode)}`, {
      responseType: 'blob',
    });
    return response.data; // Blob
  },

  async downloadQRCode(shortCode) {
    const blob = await this.getQRCodeBlob(shortCode);
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `linkforge-${shortCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  },
};
