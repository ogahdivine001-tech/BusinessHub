import api from './api';

const CHUNK = 50; // the server answers for at most 50 ids per call

// Bookmarking products to look at later.
export const savedProductService = {
  list: (page = 1) => api.get('/saved-products/mine', { params: { page } }).then((r) => r.data.data),
  save: (productId) => api.post(`/saved-products/${productId}`).then((r) => r.data.data),
  unsave: (productId) => api.delete(`/saved-products/${productId}`).then((r) => r.data.data),
  // Which of these products has this person saved? Returns an array of ids.
  async check(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const part = ids.slice(i, i + CHUNK);
      const d = await api.get('/saved-products/check', { params: { ids: part.join(',') } }).then((r) => r.data.data);
      out.push(...d.saved);
    }
    return out;
  },
};
