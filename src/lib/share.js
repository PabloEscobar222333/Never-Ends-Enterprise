// Product sharing: native share sheet on phones, fallback sheet elsewhere.
import { track } from '../api.js';
import { productPath, formatCedis } from './format.js';

export function shareUrl(product, channel) {
  const url = new URL(productPath(product), location.origin);
  url.searchParams.set('utm_source', channel);
  return url.toString();
}

export const shareText = (product) => `${product.name} — ${formatCedis(product.price)} at Never Ends Enterprise, Abossey Okai`;

export function logShare(product, channel) {
  track(`/products/${product.id}/lead`, { type: 'share', channel });
}

const isPhone = () => window.matchMedia('(pointer: coarse)').matches && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export async function shareProduct(product) {
  if (navigator.share && isPhone()) {
    try {
      await navigator.share({ title: product.name, text: shareText(product), url: shareUrl(product, 'native') });
      logShare(product, 'native');
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // the customer closed the sheet
    }
  }
  const { openShareSheet } = await import('../components/share-sheet.js');
  openShareSheet(product);
}

export const SHARE_TARGETS = {
  whatsapp: (p) => `https://wa.me/?text=${encodeURIComponent(`${shareText(p)} ${shareUrl(p, 'whatsapp')}`)}`,
  facebook: (p) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl(p, 'facebook'))}`,
  x: (p) => `https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl(p, 'x'))}&text=${encodeURIComponent(shareText(p))}`,
  telegram: (p) => `https://t.me/share/url?url=${encodeURIComponent(shareUrl(p, 'telegram'))}&text=${encodeURIComponent(shareText(p))}`,
};

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
