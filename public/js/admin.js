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

const deleteModalBackdrop = document.getElementById('deleteModalBackdrop');
const deleteTargetTitle = document.getElementById('deleteTargetTitle');
const deleteConfirmInput = document.getElementById('deleteConfirmInput');
const confirmHardDeleteBtn = document.getElementById('confirmHardDeleteBtn');
const cancelDeleteModalBtn = document.getElementById('cancelDeleteModalBtn');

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

async function adminFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !(options.body instanceof FormData)) {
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
  document.getElementById('isFreeInput').checked = true;
  document.getElementById('isHiddenInput').checked = false;
  albumFormHeading.textContent = 'Create New Album';
  cancelEditBtn.classList.add('hidden');
}

function populateFormForEdit(album) {
  editingAlbumId.value = album._id;
  document.getElementById('titleInput').value = album.title;
  document.getElementById('slugInput').value = album.slug;
  document.getElementById('coverUrlInput').value = album.coverImageUrl || '';
  document.getElementById('qrUrlInput').value = album.paymentQrUrl || '';
  document.getElementById('pricePhotoInput').value = album.pricePerPhoto ?? 0;
  document.getElementById('priceAlbumInput').value = album.priceAllAlbum ?? 0;
  document.getElementById('creditNameInput').value = album.credit?.name || '';
  document.getElementById('creditIgInput').value = album.credit?.ig || '';
  document.getElementById('creditMessageInput').value = album.credit?.message || '';
  document.getElementById('isFreeInput').checked = Boolean(album.isFree);
  document.getElementById('isHiddenInput').checked = Boolean(album.isHidden);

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
    empty.textContent = 'No albums created yet.';
    adminAlbumsList.appendChild(empty);
    return;
  }

  for (const album of albums) {
    const item = document.createElement('div');
    item.className = 'panel stack';

    const topRow = document.createElement('div');
    topRow.className = 'meta-row';

    const titleGroup = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `${album.title} (/${album.slug})`;
    const countSpan = document.createElement('span');
    countSpan.className = 'muted';
    countSpan.textContent = ` • ${album.photoCount} photo(s)`;
    titleGroup.append(title, countSpan);

    const badges = document.createElement('div');
    badges.className = 'btn-row';

    const tierBadge = document.createElement('span');
    tierBadge.className = `badge ${album.isFree ? 'badge-free' : 'badge-paid'}`;
    tierBadge.textContent = album.isFree ? 'Free' : 'Paid';
    badges.appendChild(tierBadge);

    if (album.isHidden) {
      const hiddenBadge = document.createElement('span');
      hiddenBadge.className = 'badge badge-hidden';
      hiddenBadge.textContent = 'Hidden';
      badges.appendChild(hiddenBadge);
    }

    topRow.append(titleGroup, badges);

    // Photo Upload Form per Album
    const uploadRow = document.createElement('form');
    uploadRow.className = 'btn-row';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/jpeg,image/png,image/webp';
    fileInput.multiple = true;
    fileInput.required = true;

    const uploadBtn = document.createElement('button');
    uploadBtn.type = 'submit';
    uploadBtn.className = 'btn btn-primary';
    uploadBtn.textContent = 'Upload Photos';

    uploadRow.append(fileInput, uploadBtn);
    uploadRow.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!fileInput.files.length) return;

      const formData = new FormData();
      for (const file of fileInput.files) {
        formData.append('photos', file);
      }

      uploadBtn.disabled = true;
      notify(`Uploading ${fileInput.files.length} photo(s) to R2...`);
      try {
        const res = await adminFetch(`/api/admin/albums/${encodeURIComponent(album._id)}/photos`, {
          method: 'POST',
          body: formData
        });
        notify(`Uploaded ${res.uploadedCount} photo(s) to "${album.title}".`);
        fileInput.value = '';
        await refreshAlbums();
      } catch (err) {
        notify(`Upload error: ${err.message}`);
      } finally {
        uploadBtn.disabled = false;
      }
    });

    // Action Controls
    const actionRow = document.createElement('div');
    actionRow.className = 'btn-row';

    const viewLink = document.createElement('a');
    viewLink.className = 'btn';
    viewLink.href = `/?album=${encodeURIComponent(album.slug)}`;
    viewLink.target = '_blank';
    viewLink.rel = 'noopener noreferrer';
    viewLink.textContent = 'Open Public Link';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn';
    editBtn.textContent = 'Edit Settings';
    editBtn.addEventListener('click', () => populateFormForEdit(album));

    const toggleHiddenBtn = document.createElement('button');
    toggleHiddenBtn.type = 'button';
    toggleHiddenBtn.className = 'btn';
    toggleHiddenBtn.textContent = album.isHidden ? 'Publish Album' : 'Hide Album';
    toggleHiddenBtn.addEventListener('click', async () => {
      try {
        await adminFetch(`/api/admin/albums/${encodeURIComponent(album._id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ isHidden: !album.isHidden })
        });
        notify(`Album "${album.title}" is now ${!album.isHidden ? 'hidden' : 'public'}.`);
        await refreshAlbums();
      } catch (err) {
        notify(err.message);
      }
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger';
    deleteBtn.textContent = 'Hard Delete';
    deleteBtn.addEventListener('click', () => openDeleteModal(album));

    actionRow.append(viewLink, editBtn, toggleHiddenBtn, deleteBtn);
    item.append(topRow, uploadRow, actionRow);
    adminAlbumsList.appendChild(item);
  }
}

function openDeleteModal(album) {
  pendingDeleteAlbum = album;
  deleteTargetTitle.textContent = album.title;
  deleteConfirmInput.value = '';
  confirmHardDeleteBtn.disabled = true;
  deleteModalBackdrop.classList.remove('hidden');
}

function closeDeleteModal() {
  pendingDeleteAlbum = null;
  deleteConfirmInput.value = '';
  confirmHardDeleteBtn.disabled = true;
  deleteModalBackdrop.classList.add('hidden');
}

deleteConfirmInput.addEventListener('input', () => {
  confirmHardDeleteBtn.disabled =
    !pendingDeleteAlbum || deleteConfirmInput.value !== pendingDeleteAlbum.title;
});

cancelDeleteModalBtn.addEventListener('click', closeDeleteModal);

confirmHardDeleteBtn.addEventListener('click', async () => {
  if (!pendingDeleteAlbum) return;
  confirmHardDeleteBtn.disabled = true;

  try {
    const target = pendingDeleteAlbum;
    const res = await adminFetch(`/api/admin/albums/${encodeURIComponent(target._id)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmTitle: deleteConfirmInput.value })
    });
    closeDeleteModal();
    notify(
      `Deleted "${target.title}" (${res.deletedPhotosCount} DB photos, ${res.deletedR2ObjectsCount} R2 objects).`
    );
    await refreshAlbums();
  } catch (err) {
    notify(`Delete failed: ${err.message}`);
    confirmHardDeleteBtn.disabled = false;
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
    coverImageUrl: document.getElementById('coverUrlInput').value.trim(),
    paymentQrUrl: document.getElementById('qrUrlInput').value.trim(),
    pricePerPhoto: Number(document.getElementById('pricePhotoInput').value || 0),
    priceAllAlbum: Number(document.getElementById('priceAlbumInput').value || 0),
    isFree: document.getElementById('isFreeInput').checked,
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
      notify('Album updated.');
    } else {
      await adminFetch('/api/admin/albums', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      notify('Album created.');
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