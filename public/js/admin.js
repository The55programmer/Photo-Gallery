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
const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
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
  document.getElementById('isHiddenInput').checked = false;
  albumFormHeading.textContent = 'Add Google Photos Album';
  cancelEditBtn.classList.add('hidden');
}

function populateFormForEdit(album) {
  editingAlbumId.value = album._id;
  document.getElementById('titleInput').value = album.title;
  document.getElementById('googleUrlInput').value = album.googlePhotosUrl || '';
  document.getElementById('slugInput').value = album.slug;
  document.getElementById('coverUrlInput').value = album.coverImageUrl || '';
  document.getElementById('descriptionInput').value = album.description || '';
  document.getElementById('creditNameInput').value = album.credit?.name || '';
  document.getElementById('creditIgInput').value = album.credit?.ig || '';
  document.getElementById('creditMessageInput').value = album.credit?.message || '';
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
    empty.textContent = 'No albums added yet.';
    adminAlbumsList.appendChild(empty);
    return;
  }

  for (const album of albums) {
    const item = document.createElement('div');
    item.className = 'panel stack';

    const topRow = document.createElement('div');
    topRow.className = 'meta-row';

    const title = document.createElement('strong');
    title.textContent = `${album.title} (/?album=${album.slug})`;

    const badges = document.createElement('div');
    badges.className = 'btn-row';

    if (album.isHidden) {
      const hiddenBadge = document.createElement('span');
      hiddenBadge.className = 'badge badge-hidden';
      hiddenBadge.textContent = 'Hidden';
      badges.appendChild(hiddenBadge);
    } else {
      const pubBadge = document.createElement('span');
      pubBadge.className = 'badge badge-free';
      pubBadge.textContent = 'Published';
      badges.appendChild(pubBadge);
    }

    topRow.append(title, badges);

    const urlLine = document.createElement('p');
    urlLine.className = 'muted';
    urlLine.textContent = album.googlePhotosUrl;

    const actionRow = document.createElement('div');
    actionRow.className = 'btn-row';

    const viewGalleryLink = document.createElement('a');
    viewGalleryLink.className = 'btn';
    viewGalleryLink.href = `/?album=${encodeURIComponent(album.slug)}`;
    viewGalleryLink.target = '_blank';
    viewGalleryLink.rel = 'noopener noreferrer';
    viewGalleryLink.textContent = 'Open Gallery Modal';

    const openGoogleLink = document.createElement('a');
    openGoogleLink.className = 'btn';
    openGoogleLink.href = album.googlePhotosUrl;
    openGoogleLink.target = '_blank';
    openGoogleLink.rel = 'noopener noreferrer';
    openGoogleLink.textContent = 'Test Google Photos Link';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn';
    editBtn.textContent = 'Edit';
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
        notify(`Album "${album.title}" is now ${!album.isHidden ? 'hidden' : 'published'}.`);
        await refreshAlbums();
      } catch (err) {
        notify(err.message);
      }
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => openDeleteModal(album));

    actionRow.append(viewGalleryLink, openGoogleLink, editBtn, toggleHiddenBtn, deleteBtn);
    item.append(topRow, urlLine, actionRow);
    adminAlbumsList.appendChild(item);
  }
}

function openDeleteModal(album) {
  pendingDeleteAlbum = album;
  deleteTargetTitle.textContent = album.title;
  deleteConfirmInput.value = '';
  confirmDeleteBtn.disabled = true;
  deleteModalBackdrop.classList.remove('hidden');
}

function closeDeleteModal() {
  pendingDeleteAlbum = null;
  deleteConfirmInput.value = '';
  confirmDeleteBtn.disabled = true;
  deleteModalBackdrop.classList.add('hidden');
}

deleteConfirmInput.addEventListener('input', () => {
  confirmDeleteBtn.disabled =
    !pendingDeleteAlbum || deleteConfirmInput.value !== pendingDeleteAlbum.title;
});

cancelDeleteModalBtn.addEventListener('click', closeDeleteModal);

confirmDeleteBtn.addEventListener('click', async () => {
  if (!pendingDeleteAlbum) return;
  confirmDeleteBtn.disabled = true;

  try {
    const target = pendingDeleteAlbum;
    await adminFetch(`/api/admin/albums/${encodeURIComponent(target._id)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmTitle: deleteConfirmInput.value })
    });
    closeDeleteModal();
    notify(`Deleted "${target.title}".`);
    await refreshAlbums();
  } catch (err) {
    notify(`Delete failed: ${err.message}`);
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
    googlePhotosUrl: document.getElementById('googleUrlInput').value.trim(),
    coverImageUrl: document.getElementById('coverUrlInput').value.trim(),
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
      notify('Album updated.');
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