// WhatsApp links. Number cleaning follows the proven marketplace rules.
import { track } from '../api.js';
import { formatCedisTight, productPath } from './format.js';
import { showToast } from '../components/toast.js';

/**
 * Keep digits only, drop a leading 00, turn 0XXXXXXXXX into 233XXXXXXXXX, add 233 to a 9-digit number.
 * Returns { digits } or { error }.
 */
export function cleanWhatsAppNumber(input) {
  let digits = String(input || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) digits = '233' + digits.slice(1);
  else if (digits.length === 9) digits = '233' + digits;
  if (digits.length < 8) return { error: 'The shop WhatsApp number is not set up correctly yet. Please call the shop instead.' };
  return { digits };
}

export function waLink(number, message) {
  const { digits, error } = cleanWhatsAppNumber(number);
  if (error) return { error };
  return { url: `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ''}` };
}

export function productMessage(product, shopName = 'Never Ends Enterprise') {
  const link = `${location.origin}${productPath(product)}`;
  return `Hello ${shopName}, I'm interested in "${product.name}" (${formatCedisTight(product.price)}). ${link} Is it still available?`;
}

export const generalMessage = (shopName = 'Never Ends Enterprise') => `Hello ${shopName}, I'm looking for a radiator for my car.`;

/** Open in a new tab; if the browser blocks it, go there in the same tab. */
export function openExternal(url) {
  const win = window.open(url, '_blank', 'noopener');
  if (!win) window.location.href = url;
}

/** Chat about a product (logs the lead without waiting). */
export function chatAboutProduct(product, shop) {
  const { url, error } = waLink(shop?.whatsapp_phone || shop?.phone, productMessage(product, shop?.name));
  if (error) return showToast(error, 'error');
  track(`/products/${product.id}/lead`, { type: 'whatsapp' });
  openExternal(url);
}

export function chatGeneral(shop) {
  const { url, error } = waLink(shop?.whatsapp_phone || shop?.phone, generalMessage(shop?.name));
  if (error) return showToast(error, 'error');
  track('/shop/lead', { type: 'whatsapp' });
  openExternal(url);
}

/** Google Maps directions with no origin, so the maps app starts from the customer's position. */
export function directionsUrl(shop) {
  if (!shop || shop.latitude == null || shop.longitude == null) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${shop.latitude},${shop.longitude}`;
}

export function openDirections(shop, productId) {
  const url = directionsUrl(shop);
  if (!url) return showToast('The shop location has not been set yet.', 'warning');
  track(productId ? `/products/${productId}/lead` : '/shop/lead', { type: 'maps' });
  openExternal(url);
}

export function telHref(shop) {
  const n = String(shop?.phone || shop?.whatsapp_phone || '').replace(/[^\d+]/g, '');
  return n ? `tel:${n}` : null;
}

export function logCall(productId) {
  track(productId ? `/products/${productId}/lead` : '/shop/lead', { type: 'call' });
}
