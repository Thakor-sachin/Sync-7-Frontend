import axios from 'axios';

// Create configured axios instance
const getApiBaseUrl = () => {
  const envUrl = import.meta.env?.VITE_API_URL || '/api';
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

// Parse filename from Content-Disposition header
export const parseDownloadFilename = (contentDisposition, fallback = 'cleaned_file') => {
  if (!contentDisposition || typeof contentDisposition !== 'string') return fallback;
  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return utf8Match[1].trim().replace(/^"|"$/g, '');
    }
  }
  const match = contentDisposition.match(/filename="?([^";]+)"?/i);
  return match?.[1]?.trim() || fallback;
};

// Normalize FastAPI JSON or Blob error responses (400, 415, 404, 429)
export const extractApiErrorMessage = async (error, fallback = 'Request failed') => {
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (typeof parsed?.detail === 'string' && parsed.detail.trim()) {
        return parsed.detail;
      }
    } catch {
      // Fall through to status/fallback handling
    }
  }
  const detail = data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => d.msg || JSON.stringify(d)).join(', ');
  }
  const status = error?.response?.status;
  if (status === 400) return 'Invalid or empty file upload.';
  if (status === 415) return 'Unsupported or corrupted file format.';
  return error?.message || fallback;
};

// Inspect file metadata via backend endpoint
export const inspectMetadataApi = async (file, includeHex = true) => {
  const formData = new FormData();
  formData.append('file', file);
  try {
    const response = await api.post(`/metadata/inspect?include_hex=${includeHex}`, formData);
    return response.data;
  } catch (error) {
    throw new Error(await extractApiErrorMessage(error, 'Failed to inspect file metadata.'));
  }
};

// Strip file metadata via backend endpoint and return Blob + filename
export const stripMetadataApi = async (file) => {
  const formData = new FormData();
  formData.append('file', file);
  try {
    const response = await api.post('/metadata/strip', formData, { responseType: 'blob' });
    const disposition = response.headers?.['content-disposition'];
    const filename = parseDownloadFilename(disposition, `cleaned_${file?.name || 'file'}`);
    return {
      blob: response.data,
      filename,
      stripped: response.headers?.['x-metadata-stripped'] === 'true',
    };
  } catch (error) {
    throw new Error(await extractApiErrorMessage(error, 'Failed to strip file metadata.'));
  }
};

export default api;
