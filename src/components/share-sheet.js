// Fallback share sheet: WhatsApp, Facebook, X, Telegram, Copy link, Save photo (Instagram/TikTok hint).
import { openModal } from './modal.js';
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/escape.js';
import { SHARE_TARGETS, shareUrl, copyText, logShare } from '../lib/share.js';
import { openExternal } from '../lib/whatsapp.js';
import { showToast } from './toast.js';

const OPTIONS = [
  { key: 'whatsapp', label: 'WhatsApp', bg: '#0A7D3B', ic: 'whatsapp' },
  { key: 'facebook', label: 'Facebook', bg: '#1A56C4', ic: 'facebook' },
  { key: 'x', label: 'X', bg: '#0B0B0B', ic: 'x' },
  { key: 'telegram', label: 'Telegram', bg: '#1E7DB8', ic: 'telegram' },
];

export function openShareSheet(product) {
  const link = shareUrl(product, 'copy');
  const hasPhoto = !!(product.cover || product.images?.[0]);
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="share-grid">
      ${OPTIONS.map((o) => `
        <button type="button" class="share-option" data-channel="${o.key}">
          <span class="share-icon" style="background:${o.bg}">${icon(o.ic)}</span>${o.label}
        </button>`).join('')}
      <button type="button" class="share-option" data-copy>
        <span class="share-icon" style="background:#5F6B63">${icon('link')}</span>Copy link
      </button>
      ${hasPhoto ? `<button type="button" class="share-option" data-photo>
        <span class="share-icon" style="background:#8A2E8F">${icon('download')}</span>Save photo
      </button>` : ''}
    </div>
    <div class="share-link-row">
      <label class="sr-only" for="share-link">Product link</label>
      <input id="share-link" class="input input-soft" readonly value="${escapeHtml(link)}" />
      <button type="button" class="btn btn-black" data-copy>${icon('copy')} Copy</button>
    </div>
    <p class="share-hint">${icon('instagram')} <strong>Instagram or TikTok?</strong> They do not accept shared web links. Copy the link and save the photo, then post the photo to your story and paste the link in the caption, a link sticker or your bio.</p>`;

  const modal = openModal({ title: `Share "${product.name}"`, content });

  content.addEventListener('click', async (e) => {
    const channelBtn = e.target.closest('[data-channel]');
    if (channelBtn) {
      const channel = channelBtn.dataset.channel;
      logShare(product, channel);
      openExternal(SHARE_TARGETS[channel](product));
      modal.close();
      return;
    }
    if (e.target.closest('[data-copy]')) {
      const ok = await copyText(link);
      if (ok) {
        logShare(product, 'copy');
        showToast('Link copied. Paste it anywhere to share.', 'success');
      } else showToast('Could not copy. Press and hold the link to copy it.', 'warning');
      return;
    }
    if (e.target.closest('[data-photo]')) {
      const src = product.cover || product.images?.[0];
      try {
        const res = await fetch(src);
        const blob = await res.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${product.slug || 'product'}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        logShare(product, 'photo');
        await copyText(link);
        showToast('Photo saved and link copied. Post the photo and paste the link.', 'success');
      } catch {
        showToast('Could not save the photo. Press and hold the image to save it.', 'warning');
      }
    }
  });
}
