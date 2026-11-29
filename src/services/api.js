import axios from 'axios';

// Create configured axios instance
const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL || '/api';
  const cleaned = envUrl.replace(/\/+$/, '');
  return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`;
};

const api = axios.create({
  baseURL: getApiBaseUrl(),
});

// System check API call helper
export const checkSystemHealth = async () => {
  try {
    const response = await api.get('/health');
    return response.data;
  } catch (error) {
    console.error('Failed to contact server health endpoint:', error);
    throw error;
  }
};

// Create a text share
export const createTextShare = async (content, options = {}) => {
  const {
    expiration_option = '24 Hours',
    max_retrievals = null,
    delete_after_limit = true,
    preserve_original_quality = true,
  } = options;

  const response = await api.post('/shares/text', {
    content,
    expiration_option,
    max_retrievals,
    delete_after_limit,
    preserve_original_quality,
  });
  return response.data;
};

// Create a file share
export const createFileShare = async (file, options = {}) => {
  const {
    expiration_option = '24 Hours',
    max_retrievals = null,
    delete_after_limit = true,
    preserve_original_quality = true,
  } = options;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('expiration_option', expiration_option);
  if (max_retrievals !== null && max_retrievals !== undefined) {
    formData.append('max_retrievals', String(max_retrievals));
  }
  formData.append('delete_after_limit', String(Boolean(delete_after_limit)));
  formData.append('preserve_original_quality', String(Boolean(preserve_original_quality)));

  const response = await api.post('/shares/file', formData);
  return response.data;
};

// Retrieve a share metadata/content by PIN
export const retrieveShare = async (pin) => {
  const response = await api.get(`/shares/${pin}`);
  return response.data;
};

// Helper to get download URL
export const getDownloadUrl = (pin) => {
  const base = getApiBaseUrl();
  return `${base}/shares/${pin}/download`;
};

export default api;
