const loginSection = document.getElementById('loginSection');
const dashboardSection = document.getElementById('dashboardSection');
const logoutBtn = document.getElementById('logoutBtn');
const statusEl = document.getElementById('adminStatus');

const loginForm = document.getElementById('loginForm');
const albumForm = document.getElementById('albumForm');
const albumFormHeading = document.getElementById('albumFormHeading');
const editingAlbumId = document.getElementById('editingAlbumId');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const adminAlbumsList = document.getElementById('adminAlbumsList');

const googleUrlInput = document.getElementById('googleUrlInput');
const autoFetchCoverBtn = document.getElementById('autoFetchCoverBtn');
const coverDropzone = document.getElementById('coverDropzone');
const coverFileInput = document.getElementById('coverFileInput');
const coverPreviewWrap = document.getElementById('coverPreviewWrap');
const coverPreviewImg = document.getElementById('coverPreviewImg');
const clearCoverBtn = document.getElementById('clearCoverBtn');

const deleteModalBackdrop = document.getElementById('deleteModalBackdrop');
const deleteTargetTitle = document.getElementById('deleteTargetTitle');
const deleteConfirmInput = document.getElementById('deleteConfirmInput');
const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
const cancelDeleteModalBtn = document.getElementById('cancelDeleteModalBtn');

let currentCoverData = '';
let pendingDeleteAlbum = null;

function notify(msg) {
  if (!msg) {
    statusEl.classList.add('hidden');
    statusEl.textContent = '';
    return;
  }
  statusEl.textContent = msg;
  statusEl.classList.remove('hidden');
}

function setCoverPreview(dataOrUrl) {
  currentCoverData = dataOrUrl || '';
  if (currentCoverData) {
    coverPreviewImg.src = currentCoverData;
    coverPreviewWrap.classList.remove('hidden');
  } else {
    coverPreviewImg.src = '';
    coverPreviewWrap.classList.add('hidden');
  }
}

// Client-side Canvas resizer -> crisp 900px WebP (~45 KB) stored right in MongoDB!
async function compressImageFileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const MAX_W = 900;
      const scale = img.width > MAX_W ? MAX_W / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let webp = canvas.toDataURL('image/webp', 0.82);
      if (!webp.startsWith('data:image/webp')) {
        webp = canvas.toDataURL('image/jpeg', 0.82);
      }
      resolve(webp);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file selected.'));
    };
    img.src = objectUrl;
  });
}

async function handleSelectedCoverFile(file) {
  if (!file) return;
  try {
    const compressed = await compressImageFileToDataUrl(file);
    setCoverPreview(compressed);
    notify('Custom cover photo ready!');
  } catch (err) {
    notify(err.message);
  }
}

coverDropzone.addEventListener('click', () => coverFileInput.click());
coverFileInput.addEventListener('change', () => {
  if (coverFileInput.files[0]) handleSelectedCoverFile(coverFileInput.files[0]);
});
coverDropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  coverDropzone.classList.add('dragover');
});
coverDropzone.addEventListener('dragleave', () => coverDropzone.classList.remove('dragover'));
coverDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  coverDropzone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) handleSelectedCoverFile(e.dataTransfer.files[0]);
});
clearCoverBtn.addEventListener('click', () => {
  coverFileInput.value = '';
  setCoverPreview('');
});

async function adminFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.endsWith('/login') && !url.endsWith('/me')) {
    showLoginView();
  }
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

async function triggerAutoGrabCover() {
  const url = googleUrlInput.value.trim();
  if (!url) {
    notify('Paste your Google Photos share link first.');
    return;
  }
  autoFetchCoverBtn.disabled = true;
  notify('Grabbing album cover & title from Google Photos...');
  try {
    const res = await adminFetch('/api/admin/extract-google-cover', {
      method: 'POST',
      body: JSON.stringify({ googlePhotosUrl: url })
    });
    setCoverPreview(res.coverDataUrl);
    const titleInput = document.getElementById('titleInput');
    if (!titleInput.value.trim() && res.suggestedTitle) {
      titleInput.value = res.suggestedTitle;
    }
    notify('✨ Grabbed cover photo directly from Google Photos!');
  } catch (err) {
    notify(err.message);
  } finally {
    autoFetchCoverBtn.disabled = false;
  }
}

autoFetchCoverBtn.addEventListener('click', triggerAutoGrabCover);
// Auto-grab automatically when pasting a link if no cover is chosen yet!
googleUrlInput.addEventListener('paste', () => {
  setTimeout(() => {
    if (!currentCoverData && googleUrlInput.value.trim().startsWith('https://photos.')) {
      triggerAutoGrabCover();
    }
  }, 150);
});

function showLoginView() {
  loginSection.classList.remove('hidden');
  dashboardSection.classList.add('hidden');
  logoutBtn.classList.add('hidden');
}

function showDashboardView() {
  loginSection.classList.add('hidden');
  dashboardSection.classList.remove('hidden');
  logoutBtn.classList.remove('hidden');
}

function resetAlbumForm() {
  albumForm.reset();
  editingAlbumId.value = '';
  setCoverPreview('');
  document.getElementById('isHiddenInput').checked = false;
  albumFormHeading.textContent = 'Publish Google Photos Album';
  cancelEditBtn.classList.add('hidden');
}

function populateFormForEdit(album) {
  editingAlbumId.value = album._id;
  document.getElementById('titleInput').value = album.title;
  googleUrlInput.value = album.googlePhotosUrl || '';
  document.getElementById('slugInput').value = album.slug;
  document.getElementById('descriptionInput').value = album.description || '';
  document.getElementById('creditNameInput').value = album.credit?.name || '';
  document.getElementById('creditIgInput').value = album.credit?.ig || '';
  document.getElementById('creditMessageInput').value = album.credit?.message || '';
  document.getElementById('isHiddenInput').checked = Boolean(album.isHidden);
  setCoverPreview(album.coverImageUrl || '');

  albumFormHeading.textContent = `Edit Album: ${album.title}`;
  cancelEditBtn.classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function refreshAlbums() {
  const { albums } = await adminFetch('/api/admin/albums');
  adminAlbumsList.replaceChildren();

  if (!albums.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No albums published yet.';
    adminAlbumsList.appendChild(empty);
    return;
  }

  for (const album of albums) {
    const item = document.createElement('div');
    item.className = 'panel stack';

    const row = document.createElement('div');
    row.className = 'admin-album-row';

    if (album.coverImageUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'admin-thumb';
      thumb.src = album.coverImageUrl;
      thumb.alt = album.title;
      thumb.onerror = () => thumb.remove();
      row.appendChild(thumb);
    }

    const info = document.createElement('div');
    info.style.flex = '1';

    const title = document.createElement('strong');
    title.textContent = album.title;

    const sub = document.createElement('p');
    sub.className = 'muted';
    sub.textContent = `/?album=${album.slug}`;

    info.append(title, sub);

    const badge = document.createElement('span');
    badge.className = `badge ${album.isHidden ? 'badge-hidden' : 'badge-free'}`;
    badge.textContent = album.isHidden ? 'Hidden' : 'Published';

    row.append(info, badge);

    const actionRow = document.createElement('div');
    actionRow.className = 'btn-row';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn';
    editBtn.textContent = 'Edit / Change Cover';
    editBtn.addEventListener('click', () => populateFormForEdit(album));

    const toggleHiddenBtn = document.createElement('button');
    toggleHiddenBtn.type = 'button';
    toggleHiddenBtn.className = 'btn';
    toggleHiddenBtn.textContent = album.isHidden ? 'Publish' : 'Hide';
    toggleHiddenBtn.addEventListener('click', async () => {
      try {
        await adminFetch(`/api/admin/albums/${encodeURIComponent(album._id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ isHidden: !album.isHidden })
        });
        await refreshAlbums();
      } catch (err) {
        notify(err.message);
      }
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => {
      pendingDeleteAlbum = album;
      deleteTargetTitle.textContent = album.title;
      deleteConfirmInput.value = '';
      confirmDeleteBtn.disabled = true;
      deleteModalBackdrop.classList.remove('hidden');
    });

    actionRow.append(editBtn, toggleHiddenBtn, deleteBtn);
    item.append(row, actionRow);
    adminAlbumsList.appendChild(item);
  }
}

deleteConfirmInput.addEventListener('input', () => {
  confirmDeleteBtn.disabled = !pendingDeleteAlbum || deleteConfirmInput.value !== pendingDeleteAlbum.title;
});

cancelDeleteModalBtn.addEventListener('click', () => {
  pendingDeleteAlbum = null;
  deleteModalBackdrop.classList.add('hidden');
});

confirmDeleteBtn.addEventListener('click', async () => {
  if (!pendingDeleteAlbum) return;
  confirmDeleteBtn.disabled = true;
  try {
    await adminFetch(`/api/admin/albums/${encodeURIComponent(pendingDeleteAlbum._id)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmTitle: deleteConfirmInput.value })
    });
    deleteModalBackdrop.classList.add('hidden');
    notify(`Deleted "${pendingDeleteAlbum.title}".`);
    pendingDeleteAlbum = null;
    await refreshAlbums();
  } catch (err) {
    notify(err.message);
    confirmDeleteBtn.disabled = false;
  }
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  notify('');
  try {
    await adminFetch('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({
        username: document.getElementById('usernameInput').value,
        password: document.getElementById('passwordInput').value
      })
    });
    loginForm.reset();
    showDashboardView();
    await refreshAlbums();
  } catch (err) {
    notify(err.message);
  }
});

logoutBtn.addEventListener('click', async () => {
  await adminFetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
  showLoginView();
});

cancelEditBtn.addEventListener('click', resetAlbumForm);

albumForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    title: document.getElementById('titleInput').value.trim(),
    googlePhotosUrl: googleUrlInput.value.trim(),
    coverImageUrl: currentCoverData,
    description: document.getElementById('descriptionInput').value.trim(),
    isHidden: document.getElementById('isHiddenInput').checked,
    credit: {
      name: document.getElementById('creditNameInput').value.trim(),
      ig: document.getElementById('creditIgInput').value.trim(),
      message: document.getElementById('creditMessageInput').value.trim()
    }
  };

  const slugVal = document.getElementById('slugInput').value.trim();
  if (slugVal) payload.slug = slugVal;

  try {
    const id = editingAlbumId.value;
    if (id) {
      await adminFetch(`/api/admin/albums/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      notify('Album updated!');
    } else {
      await adminFetch('/api/admin/albums', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      notify('Album published to gallery!');
    }
    resetAlbumForm();
    await refreshAlbums();
  } catch (err) {
    notify(err.message);
  }
});

async function init() {
  try {
    await adminFetch('/api/admin/me');
    showDashboardView();
    await refreshAlbums();
  } catch {
    showLoginView();
  }
}

init();