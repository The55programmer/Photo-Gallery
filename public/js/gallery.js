const albumsSection = document.getElementById('albumsSection');
const albumsGrid = document.getElementById('albumsGrid');
const albumDetailSection = document.getElementById('albumDetailSection');
const albumTitleEl = document.getElementById('albumTitle');
const albumBadgeEl = document.getElementById('albumBadge');
const albumSubtitleEl = document.getElementById('albumSubtitle');
const photosGrid = document.getElementById('photosGrid');
const backToAlbumsBtn = document.getElementById('backToAlbumsBtn');
const statusBanner = document.getElementById('galleryStatus');

const modalBackdrop = document.getElementById('photoModalBackdrop');
const modalFilename = document.getElementById('modalFilename');
const modalPreviewImg = document.getElementById('modalPreviewImg');
const modalDynamicBody = document.getElementById('modalDynamicBody');
const modalCopyFeedback = document.getElementById('modalCopyFeedback');
const closeModalBtn = document.getElementById('closeModalBtn');

let currentAlbum = null;

function safeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

function safeInstagramUrl(igHandle) {
  if (!igHandle || typeof igHandle !== 'string') return null;
  const clean = igHandle.replace(/^@/, '').trim();
  if (!/^[a-zA-Z0-9._]{1,30}$/.test(clean)) return null;
  return `https://instagram.com/${encodeURIComponent(clean)}`;
}

function setStatus(message) {
  if (!message) {
    statusBanner.classList.add('hidden');
    statusBanner.textContent = '';
    return;
  }
  statusBanner.textContent = message;
  statusBanner.classList.remove('hidden');
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    modalCopyFeedback.textContent = successMsg;
    modalCopyFeedback.classList.remove('hidden');
  } catch {
    modalCopyFeedback.textContent = 'Unable to copy automatically — please select and copy manually.';
    modalCopyFeedback.classList.remove('hidden');
  }
}

async function loadAlbumsList() {
  currentAlbum = null;
  albumDetailSection.classList.add('hidden');
  backToAlbumsBtn.classList.add('hidden');
  albumsSection.classList.remove('hidden');
  albumsGrid.replaceChildren();
  setStatus('Loading albums...');

  try {
    const res = await fetch('/api/albums');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load albums');

    setStatus('');
    if (!data.albums.length) {
      setStatus('No public albums have been published yet.');
      return;
    }

    for (const album of data.albums) {
      const card = document.createElement('article');
      card.className = 'card card-clickable';
      card.tabIndex = 0;

      const coverSrc = safeHttpUrl(album.coverImageUrl);
      if (coverSrc) {
        const img = document.createElement('img');
        img.className = 'card-thumb';
        img.loading = 'lazy';
        img.src = coverSrc;
        img.alt = album.title;
        card.appendChild(img);
      } else {
        const placeholder = document.createElement('div');
        placeholder.className = 'card-thumb';
        card.appendChild(placeholder);
      }

      const body = document.createElement('div');
      body.className = 'card-body';

      const title = document.createElement('h2');
      title.className = 'card-title';
      title.textContent = album.title;

      const meta = document.createElement('div');
      meta.className = 'meta-row';

      const dateSpan = document.createElement('span');
      dateSpan.textContent = new Date(album.createdAt).toLocaleDateString();

      const badge = document.createElement('span');
      badge.className = `badge ${album.isFree ? 'badge-free' : 'badge-paid'}`;
      badge.textContent = album.isFree ? 'Free Download' : 'Paid Album';

      meta.append(dateSpan, badge);
      body.append(title, meta);
      card.appendChild(body);

      const openHandler = () => navigateToAlbum(album.slug);
      card.addEventListener('click', openHandler);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') openHandler();
      });

      albumsGrid.appendChild(card);
    }
  } catch (err) {
    setStatus(err.message);
  }
}

async function loadAlbumBySlug(slug) {
  albumsSection.classList.add('hidden');
  albumDetailSection.classList.add('hidden');
  backToAlbumsBtn.classList.remove('hidden');
  photosGrid.replaceChildren();
  setStatus('Loading album...');

  try {
    const res = await fetch(`/api/albums/${encodeURIComponent(slug)}`);
    const data = await res.json();

    if (!res.ok) {
      setStatus(res.status === 404 ? '404 — Album not found or unavailable.' : data.error);
      return;
    }

    setStatus('');
    currentAlbum = data.album;

    albumTitleEl.textContent = currentAlbum.title;
    albumBadgeEl.className = `badge ${currentAlbum.isFree ? 'badge-free' : 'badge-paid'}`;
    albumBadgeEl.textContent = currentAlbum.isFree
      ? 'Free Original Downloads'
      : `Per Photo: ${currentAlbum.pricePerPhoto} | Full Album: ${currentAlbum.priceAllAlbum}`;

    albumSubtitleEl.textContent = currentAlbum.credit?.name
      ? `Photographed by ${currentAlbum.credit.name}`
      : `${data.photos.length} photo(s)`;

    for (const photo of data.photos) {
      const card = document.createElement('div');
      card.className = 'card card-clickable';

      const img = document.createElement('img');
      img.className = 'photo-thumb';
      img.loading = 'lazy';
      const thumbSrc = safeHttpUrl(photo.thumbUrl);
      if (thumbSrc) img.src = thumbSrc;
      img.alt = photo.filename;

      const body = document.createElement('div');
      body.className = 'card-body';
      const caption = document.createElement('div');
      caption.className = 'muted';
      caption.textContent = photo.filename;

      body.appendChild(caption);
      card.append(img, body);
      card.addEventListener('click', () => openPhotoModal(photo));
      photosGrid.appendChild(card);
    }

    albumDetailSection.classList.remove('hidden');
  } catch (err) {
    setStatus(err.message);
  }
}

function openPhotoModal(photo) {
  if (!currentAlbum) return;

  modalFilename.textContent = photo.filename;
  const thumbSrc = safeHttpUrl(photo.thumbUrl);
  modalPreviewImg.src = thumbSrc || '';
  modalCopyFeedback.classList.add('hidden');
  modalDynamicBody.replaceChildren();

  const igUrl = safeInstagramUrl(currentAlbum.credit?.ig);

  if (currentAlbum.isFree) {
    // FREE ALBUM MODAL
    const creditBox = document.createElement('div');
    creditBox.className = 'panel stack';

    const creditName = document.createElement('strong');
    creditName.textContent = currentAlbum.credit?.name
      ? `Photographer: ${currentAlbum.credit.name}`
      : 'Complimentary Event Download';
    creditBox.appendChild(creditName);

    if (currentAlbum.credit?.message) {
      const msg = document.createElement('p');
      msg.className = 'muted';
      msg.textContent = currentAlbum.credit.message;
      creditBox.appendChild(msg);
    }

    const actions = document.createElement('div');
    actions.className = 'btn-row';

    const creditString = [
      currentAlbum.credit?.name ? `Photo by ${currentAlbum.credit.name}` : '',
      currentAlbum.credit?.ig ? `(@${currentAlbum.credit.ig})` : ''
    ]
      .filter(Boolean)
      .join(' ')
      .trim() || currentAlbum.title;

    const copyCreditBtn = document.createElement('button');
    copyCreditBtn.type = 'button';
    copyCreditBtn.className = 'btn';
    copyCreditBtn.textContent = 'Copy Credit';
    copyCreditBtn.addEventListener('click', () =>
      copyText(creditString, `Copied credit: "${creditString}"`)
    );
    actions.appendChild(copyCreditBtn);

    if (igUrl) {
      const igLink = document.createElement('a');
      igLink.className = 'btn';
      igLink.href = igUrl;
      igLink.target = '_blank';
      igLink.rel = 'noopener noreferrer';
      igLink.textContent = `Instagram (@${currentAlbum.credit.ig})`;
      actions.appendChild(igLink);
    }

    const downloadLink = document.createElement('a');
    downloadLink.className = 'btn btn-primary';
    downloadLink.href = `/api/photos/${encodeURIComponent(photo._id)}/download`;
    downloadLink.textContent = 'Download Original';
    actions.appendChild(downloadLink);

    modalDynamicBody.append(creditBox, actions);
  } else {
    // PAID ALBUM MODAL
    const pricingBox = document.createElement('div');
    pricingBox.className = 'panel stack';

    const priceLine = document.createElement('strong');
    priceLine.textContent = `Single Photo: ${currentAlbum.pricePerPhoto} • Full Album: ${currentAlbum.priceAllAlbum}`;
    pricingBox.appendChild(priceLine);

    const instructions = document.createElement('p');
    instructions.className = 'muted';
    instructions.textContent =
      'Scan the payment QR code below, copy this photo filename, and send your payment slip with the filename on Instagram to receive the full-resolution original.';
    pricingBox.appendChild(instructions);

    const qrSrc = safeHttpUrl(currentAlbum.paymentQrUrl);
    if (qrSrc) {
      const qrImg = document.createElement('img');
      qrImg.className = 'qr-image';
      qrImg.src = qrSrc;
      qrImg.alt = 'Payment QR Code';
      pricingBox.appendChild(qrImg);
    }

    const actions = document.createElement('div');
    actions.className = 'btn-row';

    const copyFilenameBtn = document.createElement('button');
    copyFilenameBtn.type = 'button';
    copyFilenameBtn.className = 'btn btn-primary';
    copyFilenameBtn.textContent = 'Copy Filename';
    copyFilenameBtn.addEventListener('click', () =>
      copyText(photo.filename, `Copied filename: "${photo.filename}"`)
    );
    actions.appendChild(copyFilenameBtn);

    if (igUrl) {
      const igSlipLink = document.createElement('a');
      igSlipLink.className = 'btn';
      igSlipLink.href = igUrl;
      igSlipLink.target = '_blank';
      igSlipLink.rel = 'noopener noreferrer';
      igSlipLink.textContent = 'Send Payment Slip via Instagram';
      actions.appendChild(igSlipLink);
    }

    modalDynamicBody.append(pricingBox, actions);
  }

  modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  modalPreviewImg.src = '';
}

function navigateToAlbum(slug) {
  const url = new URL(window.location.href);
  url.searchParams.set('album', slug);
  window.history.pushState({}, '', url);
  loadAlbumBySlug(slug);
}

function routeCurrentUrl() {
  const params = new URLSearchParams(window.location.search);
  const slug = params.get('album');
  if (slug) {
    loadAlbumBySlug(slug);
  } else {
    loadAlbumsList();
  }
}

closeModalBtn.addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

backToAlbumsBtn.addEventListener('click', () => {
  const url = new URL(window.location.href);
  url.searchParams.delete('album');
  window.history.pushState({}, '', url);
  loadAlbumsList();
});

window.addEventListener('popstate', routeCurrentUrl);
routeCurrentUrl();