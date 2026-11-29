// Starts loading a product's data the moment a finger touches (or the mouse hovers) its link,
// so the product page usually has its data before the tap finishes.
import { apiRequest } from '../api.js';

const cache = new Map(); // id -> { at, promise }
const TTL = 30 * 1000;

export function fetchProduct(id) {
  const key = String(id);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = apiRequest(`/products/${key}`);
  promise.catch(() => cache.delete(key));
  cache.set(key, { at: Date.now(), promise });
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return promise;
}
