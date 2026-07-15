import axios from 'axios';

// Create configured axios instance
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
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
export const createTextShare = async (content) => {
  const response = await api.post('/shares/text', { content });
  return response.data;
};

// Create a file share
export const createFileShare = async (file) => {
  const formData = new FormData();
  formData.append('file', file);
  
  const response = await api.post('/shares/file', formData, {
    headers: {
      'Content-Type': undefined,
    },
  });
  return response.data;
};

// Retrieve a share metadata/content by PIN
export const retrieveShare = async (pin) => {
  const response = await api.get(`/shares/${pin}`);
  return response.data;
};

// Helper to get download URL
export const getDownloadUrl = (pin) => {
  const base = import.meta.env.VITE_API_URL || '/api';
  return `${base}/shares/${pin}/download`;
};

export default api;
