const albumsGrid = document.getElementById('albumsGrid');
const statusBanner = document.getElementById('galleryStatus');
const searchInput = document.getElementById('searchAlbumsInput');
const countLabel = document.getElementById('albumCountLabel');

const modalBackdrop = document.getElementById('albumModalBackdrop');
const modalTitle = document.getElementById('modalTitle');
const modalDate = document.getElementById('modalDate');
const modalCoverImg = document.getElementById('modalCoverImg');
const modalDescription = document.getElementById('modalDescription');
const modalDynamicBody = document.getElementById('modalDynamicBody');
const modalCopyFeedback = document.getElementById('modalCopyFeedback');
const closeModalBtn = document.getElementById('closeModalBtn');

const ALLOWED_GOOGLE_HOSTS = new Set(['photos.app.goo.gl', 'photos.google.com']);
let allAlbums = [];

function safeCoverUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  if (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(rawUrl)) {
    return rawUrl;
  }
  if (/^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(rawUrl) && !rawUrl.includes('..')) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (ALLOWED_GOOGLE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function safeGooglePhotosUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_GOOGLE_HOSTS.has(parsed.hostname.toLowerCase())
      ? parsed.href
      : null;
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

function formatPrettyDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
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
    modalCopyFeedback.textContent = 'Copy manually: ' + text;
    modalCopyFeedback.classList.remove('hidden');
  }
}

function createFallbackArt(title) {
  const fallback = document.createElement('div');
  fallback.className = 'album-fallback';
  const initials = (title || 'EP')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  fallback.textContent = initials || '✦';
  return fallback;
}

function renderAlbums(list) {
  albumsGrid.replaceChildren();
  countLabel.textContent = `${list.length} ${list.length === 1 ? 'Collection' : 'Collections'}`;

  if (!list.length) {
    setStatus(allAlbums.length ? 'No albums match your search.' : 'No public albums have been published yet.');
    return;
  }
  setStatus('');

  for (const album of list) {
    const card = document.createElement('article');
    card.className = 'album-card';
    card.tabIndex = 0;

    const media = document.createElement('div');
    media.className = 'album-media';

    const coverSrc = safeCoverUrl(album.coverImageUrl);
    if (coverSrc) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = coverSrc;
      img.alt = album.title;
      img.addEventListener('error', () => {
        img.replaceWith(createFallbackArt(album.title));
      });
      media.appendChild(img);
    } else {
      media.appendChild(createFallbackArt(album.title));
    }

    const pill = document.createElement('span');
    pill.className = 'album-overlay-pill';
    pill.textContent = 'Google Photos';
    media.appendChild(pill);

    const body = document.createElement('div');
    body.className = 'album-body';

    const dateEl = document.createElement('span');
    dateEl.className = 'album-date';
    dateEl.textContent = formatPrettyDate(album.createdAt);

    const titleEl = document.createElement('h2');
    titleEl.className = 'album-title';
    titleEl.textContent = album.title;

    body.append(dateEl, titleEl);

    if (album.description) {
      const descEl = document.createElement('p');
      descEl.className = 'album-desc';
      descEl.textContent = album.description;
      body.appendChild(descEl);
    }

    const footer = document.createElement('div');
    footer.className = 'album-footer';

    const creditSpan = document.createElement('span');
    creditSpan.textContent = album.credit?.name ? `By ${album.credit.name}` : 'Complimentary Access';

    const ctaSpan = document.createElement('span');
    ctaSpan.className = 'album-cta';
    ctaSpan.textContent = 'Open Gallery →';

    footer.append(creditSpan, ctaSpan);
    body.appendChild(footer);
    card.append(media, body);

    const openHandler = () => openAlbumModal(album);
    card.addEventListener('click', openHandler);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') openHandler();
    });

    albumsGrid.appendChild(card);
  }
}

function openAlbumModal(album, updateHistory = true) {
  modalDate.textContent = formatPrettyDate(album.createdAt);
  modalTitle.textContent = album.title;
  modalCopyFeedback.classList.add('hidden');
  modalDynamicBody.replaceChildren();

  const coverSrc = safeCoverUrl(album.coverImageUrl);
  if (coverSrc) {
    modalCoverImg.src = coverSrc;
    modalCoverImg.classList.remove('hidden');
    modalCoverImg.onerror = () => modalCoverImg.classList.add('hidden');
  } else {
    modalCoverImg.src = '';
    modalCoverImg.classList.add('hidden');
  }

  if (album.description) {
    modalDescription.textContent = album.description;
    modalDescription.classList.remove('hidden');
  } else {
    modalDescription.classList.add('hidden');
  }

  const creditBox = document.createElement('div');
  creditBox.className = 'panel stack';

  const creditName = document.createElement('strong');
  creditName.textContent = album.credit?.name
    ? `Photographed by ${album.credit.name}`
    : 'Complimentary Event Gallery';
  creditBox.appendChild(creditName);

  if (album.credit?.message) {
    const msg = document.createElement('p');
    msg.className = 'muted';
    msg.textContent = album.credit.message;
    creditBox.appendChild(msg);
  }

  const actions = document.createElement('div');
  actions.className = 'btn-row';

  const creditString =
    [
      album.credit?.name ? `Photo by ${album.credit.name}` : '',
      album.credit?.ig ? `(@${album.credit.ig})` : ''
    ]
      .filter(Boolean)
      .join(' ')
      .trim() || album.title;

  const copyCreditBtn = document.createElement('button');
  copyCreditBtn.type = 'button';
  copyCreditBtn.className = 'btn';
  copyCreditBtn.textContent = 'Copy Credit';
  copyCreditBtn.addEventListener('click', () =>
    copyText(creditString, `✓ Copied: "${creditString}"`)
  );
  actions.appendChild(copyCreditBtn);

  const igUrl = safeInstagramUrl(album.credit?.ig);
  if (igUrl) {
    const igLink = document.createElement('a');
    igLink.className = 'btn';
    igLink.href = igUrl;
    igLink.target = '_blank';
    igLink.rel = 'noopener noreferrer';
    igLink.textContent = `Instagram @${album.credit.ig}`;
    actions.appendChild(igLink);
  }

  const googleUrl = safeGooglePhotosUrl(album.googlePhotosUrl);
  if (googleUrl) {
    const openGoogleBtn = document.createElement('a');
    openGoogleBtn.className = 'btn btn-primary';
    openGoogleBtn.href = googleUrl;
    openGoogleBtn.target = '_blank';
    openGoogleBtn.rel = 'noopener noreferrer';
    openGoogleBtn.textContent = 'Open Google Photos Album ↗';
    actions.appendChild(openGoogleBtn);
  }

  modalDynamicBody.append(creditBox, actions);
  modalBackdrop.classList.remove('hidden');

  if (updateHistory) {
    const url = new URL(window.location.href);
    url.searchParams.set('album', album.slug);
    window.history.pushState({}, '', url);
  }
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  modalCoverImg.src = '';
  const url = new URL(window.location.href);
  if (url.searchParams.has('album')) {
    url.searchParams.delete('album');
    window.history.pushState({}, '', url);
  }
}

searchInput.addEventListener('input', () => {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) {
    renderAlbums(allAlbums);
    return;
  }
  renderAlbums(
    allAlbums.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        (a.description && a.description.toLowerCase().includes(q)) ||
        (a.credit?.name && a.credit.name.toLowerCase().includes(q))
    )
  );
});

async function initGallery() {
  setStatus('Loading curated collections...');
  try {
    const res = await fetch('/api/albums');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load albums');

    allAlbums = data.albums || [];
    renderAlbums(allAlbums);

    const targetSlug = new URLSearchParams(window.location.search).get('album');
    if (targetSlug) {
      const singleRes = await fetch(`/api/albums/${encodeURIComponent(targetSlug)}`);
      if (singleRes.ok) {
        const singleData = await singleRes.json();
        openAlbumModal(singleData.album, false);
      } else {
        setStatus('Requested album was not found or is currently private.');
      }
    }
  } catch (err) {
    setStatus(err.message);
  }
}

closeModalBtn.addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

initGallery();