const albumsGrid = document.getElementById('albumsGrid');
const statusBanner = document.getElementById('galleryStatus');

const modalBackdrop = document.getElementById('albumModalBackdrop');
const modalTitle = document.getElementById('modalTitle');
const modalCoverImg = document.getElementById('modalCoverImg');
const modalDescription = document.getElementById('modalDescription');
const modalDynamicBody = document.getElementById('modalDynamicBody');
const modalCopyFeedback = document.getElementById('modalCopyFeedback');
const closeModalBtn = document.getElementById('closeModalBtn');

const ALLOWED_GOOGLE_HOSTS = new Set(['photos.app.goo.gl', 'photos.google.com']);

function safeCoverUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  if (/^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(rawUrl) && !rawUrl.includes('..')) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function safeGooglePhotosUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' && ALLOWED_GOOGLE_HOSTS.has(parsed.hostname.toLowerCase())) {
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
    modalCopyFeedback.textContent = 'Unable to copy automatically — please copy manually.';
    modalCopyFeedback.classList.remove('hidden');
  }
}

function openAlbumModal(album, updateHistory = true) {
  modalTitle.textContent = album.title;
  modalCopyFeedback.classList.add('hidden');
  modalDynamicBody.replaceChildren();

  const coverSrc = safeCoverUrl(album.coverImageUrl);
  if (coverSrc) {
    modalCoverImg.src = coverSrc;
    modalCoverImg.classList.remove('hidden');
  } else {
    modalCoverImg.src = '';
    modalCoverImg.classList.add('hidden');
  }

  if (album.description) {
    modalDescription.textContent = album.description;
    modalDescription.classList.remove('hidden');
  } else {
    modalDescription.textContent = '';
    modalDescription.classList.add('hidden');
  }

  const creditBox = document.createElement('div');
  creditBox.className = 'panel stack';

  const creditName = document.createElement('strong');
  creditName.textContent = album.credit?.name
    ? `Photographer: ${album.credit.name}`
    : 'Free Event Photo Album';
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
    copyText(creditString, `Copied credit: "${creditString}"`)
  );
  actions.appendChild(copyCreditBtn);

  const igUrl = safeInstagramUrl(album.credit?.ig);
  if (igUrl) {
    const igLink = document.createElement('a');
    igLink.className = 'btn';
    igLink.href = igUrl;
    igLink.target = '_blank';
    igLink.rel = 'noopener noreferrer';
    igLink.textContent = `Instagram (@${album.credit.ig})`;
    actions.appendChild(igLink);
  }

  const googleUrl = safeGooglePhotosUrl(album.googlePhotosUrl);
  if (googleUrl) {
    const openGoogleBtn = document.createElement('a');
    openGoogleBtn.className = 'btn btn-primary';
    openGoogleBtn.href = googleUrl;
    openGoogleBtn.target = '_blank';
    openGoogleBtn.rel = 'noopener noreferrer';
    openGoogleBtn.textContent = 'View & Download in Google Photos';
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

async function initGallery() {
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

      const coverSrc = safeCoverUrl(album.coverImageUrl);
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
      body.className = 'card-body stack';

      const title = document.createElement('h2');
      title.className = 'card-title';
      title.textContent = album.title;
      body.appendChild(title);

      if (album.description) {
        const desc = document.createElement('p');
        desc.className = 'muted';
        desc.textContent = album.description;
        body.appendChild(desc);
      }

      const meta = document.createElement('div');
      meta.className = 'meta-row';

      const dateSpan = document.createElement('span');
      dateSpan.textContent = new Date(album.createdAt).toLocaleDateString();

      const badge = document.createElement('span');
      badge.className = 'badge badge-free';
      badge.textContent = 'Google Photos';

      meta.append(dateSpan, badge);
      body.appendChild(meta);
      card.appendChild(body);

      const openHandler = () => openAlbumModal(album);
      card.addEventListener('click', openHandler);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') openHandler();
      });

      albumsGrid.appendChild(card);
    }

    // If visitor opened a direct ?album=slug link, auto-open that album (or show 404 if hidden)
    const targetSlug = new URLSearchParams(window.location.search).get('album');
    if (targetSlug) {
      const singleRes = await fetch(`/api/albums/${encodeURIComponent(targetSlug)}`);
      if (singleRes.ok) {
        const singleData = await singleRes.json();
        openAlbumModal(singleData.album, false);
      } else {
        setStatus('Requested album was not found or is currently hidden.');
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