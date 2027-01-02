import { INITIAL_PROJECTS } from './data/projects.js';
import { buildGitHubDownloadUrl, fetchGitHubUserRepos } from './utils/github.js';
import { resolveProjectLogo } from './utils/icons.js';

const STORAGE_KEY = 'nauvoo_custom_projects_v2';
const THEME_KEY = 'nauvoo_theme_v1';
const HIDDEN_KEY = 'nauvoo_hidden_ids_v1';
const ACCOUNTS_KEY = 'nauvoo_accounts_v1';

const state = {
  projects: loadProjects(),
  hiddenIds: loadHiddenIds(),
  accounts: loadAccounts(),
  installedById: {},
  autoSync: true,
  activeTab: 'apps',
  category: 'Todos os aplicativos',
  statusFilter: 'Todos',
  sortBy: 'default',
  search: '',
  view: 'grid',
  editingProjectId: null
};

function loadAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    const parsed = raw ? JSON.parse(raw) : ['JorgeMassi'];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : ['JorgeMassi'];
  } catch {
    return ['JorgeMassi'];
  }
}

function savePreferences() {
  localStorage.setItem(HIDDEN_KEY, JSON.stringify(Array.from(state.hiddenIds)));
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(state.accounts));
  fetch('/api/preferences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      accounts: state.accounts,
      autoSync: state.autoSync,
      hiddenIds: Array.from(state.hiddenIds)
    })
  }).catch(() => {});
}

function loadHiddenIds() {
  try {
    const raw = localStorage.getItem(HIDDEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveHiddenIds() {
  savePreferences();
}

function toggleHideProject(projectId) {
  if (state.hiddenIds.has(projectId)) {
    state.hiddenIds.delete(projectId);
    showToast('Aplicação reexibida no catálogo.');
  } else {
    state.hiddenIds.add(projectId);
    showToast('Aplicação ocultada. Pode geri-la no filtro "Ocultos".');
  }
  saveHiddenIds();
  render();
}

let toastTimer = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url) {
  const trimmed = String(url ?? '').trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return escapeHtml(trimmed);
  }
  return '#';
}

function loadProjects() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return [...INITIAL_PROJECTS];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.length === 0) return [...INITIAL_PROJECTS];
    return parsed;
  } catch {
    return [...INITIAL_PROJECTS];
  }
}

async function syncGitHubRepos(username, silent = false) {
  let ghProjects = null;
  try {
    const localRes = await fetch(`/api/github/repos?user=${encodeURIComponent(username)}`);
    if (localRes.ok) {
      ghProjects = await localRes.json();
    }
  } catch {
    // Fallback para API pública
  }
  if (!Array.isArray(ghProjects)) {
    ghProjects = await fetchGitHubUserRepos(username);
  }
  const byRepoUrl = new Map(
    state.projects
      .filter((p) => p.repoUrl)
      .map((p) => [p.repoUrl.toLowerCase(), p])
  );

  const fresh = [];
  for (const gh of ghProjects) {
    const key = (gh.repoUrl || '').toLowerCase();
    const existing = byRepoUrl.get(key);
    if (existing) {
      existing.stars = gh.stars;
      if (gh.version) existing.version = gh.version;
      const isGeneric =
        !existing.tagline ||
        existing.tagline.startsWith('Repositório privado no GitHub') ||
        existing.tagline.startsWith('Repositório público no GitHub');
      if (isGeneric && gh.tagline) {
        existing.tagline = gh.tagline;
        existing.description = gh.description || gh.tagline;
      }
    } else {
      fresh.push({
        ...gh,
        author: username,
        version: gh.version || '1.0.0',
        accentColor: '#6366f1',
        category: 'Nossos Projetos',
        status: 'Disponível'
      });
    }
  }

  if (fresh.length > 0 || !silent) {
    state.projects = [...fresh, ...state.projects];
  }

  // Agrupa automaticamente repositórios roci-pack-* dentro dos packages do projeto roci
  const rociProject = state.projects.find((p) => p.name.toLowerCase() === 'roci');
  if (rociProject) {
    const packRepos = state.projects.filter((p) => p.name.startsWith('roci-pack-'));
    if (packRepos.length > 0) {
      const existingPkgs = new Map((rociProject.packages || []).map((pkg) => [pkg.name, pkg]));
      for (const pack of packRepos) {
        existingPkgs.set(pack.name, {
          name: pack.name,
          version: pack.version || '1.0.0',
          kind: 'Roci Pack (GitHub)',
          url: pack.repoUrl || ''
        });
      }
      rociProject.packages = Array.from(existingPkgs.values());
    }
  }

  if (fresh.length > 0 || !silent) {
    saveProjects(state.projects);
    render();
  }
  if (!silent) {
    showToast(`${fresh.length} novos repositórios importados de "${username}".`);
  }
}

let isSyncing = false;

async function syncAllAccounts(silent = false) {
  if (isSyncing) return;
  isSyncing = true;
  try {
    for (const acc of state.accounts) {
      try {
        await syncGitHubRepos(acc, silent);
      } catch (err) {
        if (!silent) showToast(err.message || `Falha ao sincronizar "@${acc}".`);
      }
    }
  } finally {
    isSyncing = false;
  }
}

async function loadProjectsFromServer(skipAutoSync = false) {
  try {
    const prefRes = await fetch('/api/preferences');
    if (prefRes.ok) {
      const prefs = await prefRes.json();
      if (Array.isArray(prefs.accounts) && prefs.accounts.length > 0) {
        state.accounts = prefs.accounts;
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(state.accounts));
      }
      if (Array.isArray(prefs.hiddenIds) && prefs.hiddenIds.length > 0) {
        state.hiddenIds = new Set([...state.hiddenIds, ...prefs.hiddenIds]);
        localStorage.setItem(HIDDEN_KEY, JSON.stringify(Array.from(state.hiddenIds)));
      }
      if (typeof prefs.autoSync === 'boolean') {
        state.autoSync = prefs.autoSync;
      }
    }
  } catch {
    // Ignora se aberto fora do servidor local
  }

  try {
    const res = await fetch('/api/projects');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        state.projects = data;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        render();
      }
    }
  } catch {
    // Fallback para localStorage fora do servidor local
  }
  loadInstalledStatus();
  if (state.autoSync && !skipAutoSync) {
    await syncAllAccounts(true);
  }
}

async function loadInstalledStatus() {
  try {
    const res = await fetch('/api/installed');
    if (!res.ok) return;
    const data = await res.json();
    if (!Array.isArray(data)) return;
    state.installedById = Object.fromEntries(data.map((item) => [item.id, item]));
    renderProjects();
  } catch {
    // Fora do servidor local não há verificação de instalações
  }
}

function saveProjects(projects) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(projects)
  }).catch(() => {});
}

function showToast(message) {
  const toast = document.getElementById('launcher-toast');
  document.getElementById('toast-message').textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 4500);
}

function getCategories() {
  const unique = new Set(state.projects.map((p) => p.category).filter(Boolean));
  return ['Todos os aplicativos', ...unique];
}

function getFilteredProjects() {
  const q = state.search.trim().toLowerCase();
  const filtered = state.projects.filter((project) => {
    const isHidden = state.hiddenIds.has(project.id);
    if (state.statusFilter === 'Ocultos') {
      if (!isHidden) return false;
    } else {
      if (isHidden) return false;
      const matchStatus =
        state.statusFilter === 'Todos' || project.status === state.statusFilter;
      if (!matchStatus) return false;
    }

    const matchCategory =
      state.category === 'Todos os aplicativos' || project.category === state.category;
    if (!matchCategory) return false;

    if (!q) return true;
    const haystack = [
      project.name,
      project.author,
      project.tagline,
      project.description,
      project.category,
      ...(project.stack || [])
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  if (state.sortBy === 'name') {
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  }
  if (state.sortBy === 'stars') {
    return [...filtered].sort((a, b) => (b.stars || 0) - (a.stars || 0));
  }
  return filtered;
}

function getAllPackages() {
  const rows = [];
  for (const project of state.projects) {
    const pkgs = Array.isArray(project.packages) ? project.packages : [];
    for (const pkg of pkgs) {
      rows.push({
        ...pkg,
        appId: project.id,
        appName: project.name,
        appAuthor: project.author || 'Jorge Massi',
        appColor: project.accentColor || '#4f6ef7'
      });
    }
  }
  return rows;
}

function getFilteredPackages() {
  const q = state.search.trim().toLowerCase();
  return getAllPackages().filter((pkg) => {
    const matchApp = state.category === 'Todos os aplicativos' || pkg.appName === state.category;
    if (!matchApp) return false;
    if (!q) return true;
    return [pkg.name, pkg.version, pkg.kind, pkg.appName].join(' ').toLowerCase().includes(q);
  });
}

function renderCategoryFilters() {
  const container = document.getElementById('category-filters');
  const categories =
    state.activeTab === 'packages'
      ? ['Todos os aplicativos', ...new Set(getAllPackages().map((p) => p.appName))]
      : getCategories();

  if (!categories.includes(state.category)) {
    state.category = 'Todos os aplicativos';
  }

  container.innerHTML = categories
    .map(
      (cat) => `
      <button
        type="button"
        class="seg-tab ${state.category === cat ? 'active' : ''}"
        data-category="${escapeHtml(cat)}"
        role="tab"
        aria-selected="${state.category === cat}"
      >${escapeHtml(cat)}</button>`
    )
    .join('');

  container.querySelectorAll('[data-category]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.category = btn.getAttribute('data-category') || 'Todos os aplicativos';
      render();
    });
  });
}

function getIconInitials(name) {
  const clean = (name || 'N').trim();
  const parts = clean.split(/[\s-_]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function renderAppIcon(name, accentColor, iconUrl) {
  const resolved = resolveProjectLogo(name);
  const bg = accentColor || resolved.color || '#4f6ef7';
  const initials = getIconInitials(name);
  const svgInner = resolved.svg ? `<span class="app-icon-svg">${resolved.svg}</span>` : escapeHtml(initials);

  if (iconUrl) {
    return `
      <div class="app-icon" style="background: linear-gradient(135deg, ${escapeHtml(bg)}, #0f172a);">
        <img class="app-icon-img" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.style.display='none'; this.nextElementSibling.style.display='grid';" />
        <span class="app-icon-fallback" style="display:none;">${svgInner}</span>
      </div>
    `;
  }

  return `
    <div class="app-icon" style="background: linear-gradient(135deg, ${escapeHtml(bg)}, #0f172a);">
      ${svgInner}
    </div>
  `;
}

function renderPackagesView() {
  const container = document.getElementById('projects-container');
  const emptyState = document.getElementById('empty-state');
  const items = getFilteredPackages();
  const countEl = document.getElementById('items-count');
  if (countEl) countEl.textContent = `${items.length} ${items.length === 1 ? 'package' : 'packages'}`;

  container.className = state.view === 'grid' ? 'apps-grid' : 'apps-list';

  if (items.length === 0) {
    container.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  container.innerHTML = items
    .map((pkg) => {
      const openBtn = pkg.url
        ? `<a class="btn-card-action" href="${safeHref(pkg.url)}" target="_blank" rel="noopener noreferrer">Abrir Package</a>`
        : `<button class="btn-card-action" type="button" data-open-app-id="${escapeHtml(pkg.appId)}">Ver Aplicação</button>`;

      return `
        <article class="app-card">
          <div class="app-card-top">
            ${renderAppIcon(pkg.name, pkg.appColor, '')}
            <div class="app-head-info">
              <h3 class="app-name" title="${escapeHtml(pkg.name)}">${escapeHtml(pkg.name)}</h3>
              <p class="app-tagline">${escapeHtml(pkg.kind || 'Package')} · Aplicação: ${escapeHtml(pkg.appName)}</p>
            </div>
            <button class="app-menu-btn" type="button" data-open-app-id="${escapeHtml(pkg.appId)}" title="Abrir detalhes da aplicação">···</button>
          </div>

          <div class="app-meta-row">
            <span class="app-author">App <strong>${escapeHtml(pkg.appName)}</strong></span>
            <span class="app-version">Versão · <span class="app-version-val">${escapeHtml(pkg.version || 'latest')}</span></span>
          </div>

          <div class="app-card-actions">
            ${openBtn}
            <button class="btn-card-action" type="button" data-open-app-id="${escapeHtml(pkg.appId)}">Detalhes da App</button>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('[data-open-app-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const appId = btn.getAttribute('data-open-app-id');
      const project = state.projects.find((item) => item.id === appId);
      if (project) openDrawer(project);
    });
  });
}

function renderProjects() {
  if (state.activeTab === 'packages') {
    renderPackagesView();
    return;
  }
  const container = document.getElementById('projects-container');
  const emptyState = document.getElementById('empty-state');
  const items = getFilteredProjects();
  const countEl = document.getElementById('items-count');
  if (countEl) countEl.textContent = `${items.length} ${items.length === 1 ? 'item' : 'itens'}`;

  container.className = state.view === 'grid' ? 'apps-grid' : 'apps-list';

  if (items.length === 0) {
    container.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  container.innerHTML = items
    .map((p) => {
      const resolvedLogo = resolveProjectLogo(p.name);
      const color = resolvedLogo.color || p.accentColor || '#4f6ef7';
      const author = p.author || (p.isOurs ? 'Jorge Massi' : 'Comunidade');
      const versionText = p.version || '1.0.0';
      const isInstalled = p.status === 'Instalado' || p.status === 'Ativo' || p.status === 'Local';
      const versionLabel = isInstalled ? 'Versão instalada' : 'Disponível';

      const openTarget = p.openUrl || p.repoUrl;
      const primaryAction = isInstalled
        ? openTarget
          ? `<a class="btn-card-action" href="${safeHref(openTarget)}" target="_blank" rel="noopener noreferrer">Abrir</a>`
          : `<button class="btn-card-action" type="button" data-copy-path="${escapeHtml(p.localPath || '')}">Abrir Pasta</button>`
        : p.downloadUrl
          ? `<span class="app-size-hint">${typeof p.stars === 'number' ? `★ ${p.stars.toLocaleString('pt-PT')}` : '.zip'}</span>
             <a class="btn-card-action" href="${safeHref(p.downloadUrl)}" target="_blank" rel="noopener noreferrer">Instalar / Descarregar</a>`
          : `<a class="btn-card-action" href="${safeHref(p.repoUrl || '#')}" target="_blank" rel="noopener noreferrer">Ver Repositório</a>`;

      const secondaryAction =
        isInstalled && p.downloadUrl
          ? `<a class="btn-card-action" href="${safeHref(p.downloadUrl)}" target="_blank" rel="noopener noreferrer">Descarregar .zip</a>`
          : '';

      const isHidden = state.hiddenIds.has(p.id);
      const hideBtnTitle = isHidden ? 'Reexibir aplicação' : 'Ocultar aplicação';
      const hideIcon = isHidden
        ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`
        : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

      return `
        <article class="app-card">
          <div class="app-card-top">
            ${renderAppIcon(p.name, color, p.iconUrl)}
            <div class="app-head-info">
              <h3 class="app-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</h3>
              <p class="app-tagline" title="${escapeHtml(p.tagline)}">${escapeHtml(p.tagline)}</p>
            </div>
            <div class="app-card-controls">
              <button class="app-menu-btn" type="button" data-toggle-hide="${escapeHtml(p.id)}" title="${hideBtnTitle}" aria-label="${hideBtnTitle}">${hideIcon}</button>
              <button class="app-menu-btn" type="button" data-detail-id="${escapeHtml(p.id)}" title="Detalhes, repositório e guia">···</button>
            </div>
          </div>

          <div class="app-meta-row">
            <span class="app-author">Por <strong>${escapeHtml(author)}</strong></span>
            <span class="app-version">${escapeHtml(versionLabel)} · <span class="app-version-val">${escapeHtml(versionText)}</span></span>
            ${state.installedById[p.id]?.installed ? '<span class="app-installed-badge">Instalado no PC</span>' : ''}
          </div>

          <div class="app-card-actions">
            ${primaryAction}
            ${secondaryAction}
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('[data-toggle-hide]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-toggle-hide');
      if (id) toggleHideProject(id);
    });
  });

  container.querySelectorAll('[data-detail-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-detail-id');
      const project = state.projects.find((item) => item.id === id);
      if (project) openDrawer(project);
    });
  });

  container.querySelectorAll('[data-copy-path]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const localPath = btn.getAttribute('data-copy-path') || '';
      if (!localPath) return;
      await navigator.clipboard?.writeText(localPath);
      showToast(`Caminho local copiado: ${localPath}`);
    });
  });
}

function openDrawer(project) {
  const drawer = document.getElementById('detail-drawer');
  document.getElementById('drawer-category').textContent = project.category || 'Aplicação';
  document.getElementById('drawer-title').textContent = project.name;

  const quickStartBlock =
    Array.isArray(project.quickStart) && project.quickStart.length > 0
      ? `<div class="drawer-section">
          <h3>Arranque Rápido</h3>
          <pre><code>${escapeHtml(project.quickStart.join('\n'))}</code></pre>
        </div>`
      : '';

  const localPathBlock = project.localPath
    ? `<div class="drawer-section">
        <h3>Caminho Local</h3>
        <pre><code>${escapeHtml(project.localPath)}</code></pre>
      </div>`
    : '';

  const packagesList = Array.isArray(project.packages) ? project.packages : [];
  const packagesBlock = `
    <div class="drawer-section">
      <h3>Packages &amp; Dependências (${packagesList.length})</h3>
      ${
        packagesList.length > 0
          ? `<div class="stack-list">
              ${packagesList
                .map((pkg) =>
                  pkg.url
                    ? `<a class="stack-tag" href="${safeHref(pkg.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(pkg.name)}@${escapeHtml(pkg.version || 'latest')}</a>`
                    : `<span class="stack-tag">${escapeHtml(pkg.name)}@${escapeHtml(pkg.version || 'latest')}</span>`
                )
                .join('')}
            </div>`
          : '<p>Sem packages registados.</p>'
      }
    </div>
  `;

  document.getElementById('drawer-body').innerHTML = `
    <div class="drawer-section">
      <h3>Descrição</h3>
      <p>${escapeHtml(project.description || project.tagline)}</p>
    </div>
    <div class="drawer-section">
      <h3>Tecnologias</h3>
      <div class="stack-list">
        ${(project.stack || []).map((t) => `<span class="stack-tag">${escapeHtml(t)}</span>`).join('')}
      </div>
    </div>
    ${packagesBlock}
    <div class="drawer-section">
      <h3>Notas Didáticas &amp; Arquitetura</h3>
      <p>${escapeHtml(project.didacticNotes || 'Sem notas adicionais.')}</p>
    </div>
    ${localPathBlock}
    ${quickStartBlock}
    <div class="drawer-section">
      <h3>Ligações Diretas</h3>
      <div class="app-card-actions">
        ${project.repoUrl ? `<a class="btn-card-action" href="${safeHref(project.repoUrl)}" target="_blank" rel="noopener noreferrer">Repositório</a>` : ''}
        ${project.openUrl ? `<a class="btn-card-action" href="${safeHref(project.openUrl)}" target="_blank" rel="noopener noreferrer">Abrir</a>` : ''}
        ${project.downloadUrl ? `<a class="btn-card-action" href="${safeHref(project.downloadUrl)}" target="_blank" rel="noopener noreferrer">Descarregar .zip</a>` : ''}
      </div>
    </div>
    ${
      project.localPath
        ? `<div class="drawer-section">
            <h3>Ações Locais</h3>
            <div class="app-card-actions">
              <button class="btn-card-action" type="button" id="drawer-open-explorer">Abrir Pasta</button>
              <button class="btn-card-action" type="button" id="drawer-open-vscode">Abrir no VS Code</button>
            </div>
          </div>`
        : ''
    }
    <div class="drawer-section">
      <h3>Gerir Aplicação</h3>
      <div class="app-card-actions">
        <button class="btn-card-action" type="button" id="drawer-edit-project">Editar</button>
        <button class="btn-card-action" type="button" id="drawer-toggle-hide">
          ${state.hiddenIds.has(project.id) ? 'Reexibir no catálogo' : 'Ocultar'}
        </button>
        <button class="btn-card-action" type="button" id="drawer-delete-project">Remover</button>
      </div>
    </div>
  `;

  document.getElementById('drawer-open-explorer')?.addEventListener('click', async () => {
    await fetch('/api/open-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: project.id, mode: 'explorer' })
    });
    showToast(`Pasta aberta: ${project.name}`);
  });

  document.getElementById('drawer-open-vscode')?.addEventListener('click', async () => {
    await fetch('/api/open-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: project.id, mode: 'vscode' })
    });
    showToast(`A abrir "${project.name}" no VS Code...`);
  });

  document.getElementById('drawer-edit-project')?.addEventListener('click', () => {
    closeDrawer();
    openProjectModalForEdit(project);
  });

  document.getElementById('drawer-delete-project')?.addEventListener('click', () => {
    state.projects = state.projects.filter((item) => item.id !== project.id);
    state.hiddenIds.delete(project.id);
    saveProjects(state.projects);
    savePreferences();
    closeDrawer();
    render();
    showToast(`"${project.name}" removido do catálogo.`);
  });

  document.getElementById('drawer-toggle-hide')?.addEventListener('click', () => {
    toggleHideProject(project.id);
    closeDrawer();
  });

  drawer.classList.remove('hidden');
  drawer.setAttribute('aria-hidden', 'false');
}

function openProjectModalForCreate() {
  state.editingProjectId = null;
  const form = document.getElementById('new-project-form');
  form.reset();
  document.getElementById('modal-title').textContent = 'Adicionar Aplicação ao NAUVOO';
  toggleModal('project-modal', true);
}

function openProjectModalForEdit(project) {
  state.editingProjectId = project.id;
  const form = document.getElementById('new-project-form');
  document.getElementById('modal-title').textContent = `Editar ${project.name}`;
  form.name.value = project.name || '';
  form.author.value = project.author || 'Jorge Massi';
  form.tagline.value = project.tagline || '';
  form.category.value = project.category || 'Nossos Projetos';
  form.status.value = project.status || 'Instalado';
  form.repoUrl.value = project.repoUrl || '';
  form.openUrl.value = project.openUrl || '';
  form.downloadUrl.value = project.downloadUrl || '';
  form.version.value = project.version || '1.0.0';
  form.localPath.value = project.localPath || '';
  form.stack.value = (project.stack || []).join(', ');
  form.packages.value = (project.packages || [])
    .map((p) => `${p.name}@${p.version || 'latest'}`)
    .join(', ');
  toggleModal('project-modal', true);
}

function closeDrawer() {
  const drawer = document.getElementById('detail-drawer');
  drawer.classList.add('hidden');
  drawer.setAttribute('aria-hidden', 'true');
}

function toggleModal(modalId, show) {
  const modal = document.getElementById(modalId);
  modal.classList.toggle('hidden', !show);
  modal.setAttribute('aria-hidden', String(!show));
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'dark';
  applyTheme(saved);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_KEY, theme);
}

function updateHiddenCounter() {
  const opt = document.querySelector('#status-filter option[value="Ocultos"]');
  if (opt) opt.textContent = `Ocultos (${state.hiddenIds.size})`;
  const unhideBtn = document.getElementById('btn-unhide-all');
  if (unhideBtn) unhideBtn.textContent = `Reexibir ocultos (${state.hiddenIds.size})`;
}

function renderAccountsSettings() {
  const list = document.getElementById('accounts-list');
  if (!list) return;
  list.innerHTML = state.accounts
    .map(
      (acc) => `
      <span class="account-chip">
        <span>@${escapeHtml(acc)}</span>
        ${
          state.accounts.length > 1
            ? `<button class="account-remove" type="button" data-remove-account="${escapeHtml(acc)}" title="Remover conta">×</button>`
            : ''
        }
      </span>`
    )
    .join('');

  list.querySelectorAll('[data-remove-account]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-remove-account');
      state.accounts = state.accounts.filter((a) => a !== target);
      savePreferences();
      renderAccountsSettings();
      showToast(`Conta "@${target}" removida.`);
    });
  });

  const autoSyncEl = document.getElementById('pref-autosync');
  if (autoSyncEl) autoSyncEl.checked = state.autoSync;
}

async function openSettingsModal() {
  renderAccountsSettings();
  updateHiddenCounter();
  toggleModal('settings-modal', true);

  const out = document.getElementById('gh-status-output');
  if (out) {
    out.textContent = 'A verificar...';
    try {
      const res = await fetch('/api/github/status');
      if (res.ok) {
        const data = await res.json();
        out.textContent = data.output || 'Sem informação.';
      } else {
        out.textContent = 'Disponível apenas no servidor local / app desktop.';
      }
    } catch {
      out.textContent = 'Disponível apenas no servidor local / app desktop.';
    }
  }
}

function render() {
  updateHiddenCounter();
  renderCategoryFilters();
  renderProjects();
}

function setupEvents() {
  document.getElementById('search-input').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderProjects();
  });

  document.getElementById('status-filter').addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    renderProjects();
  });

  document.getElementById('sort-filter').addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderProjects();
  });

  document.getElementById('view-grid').addEventListener('click', () => {
    state.view = 'grid';
    document.getElementById('view-grid').classList.add('active');
    document.getElementById('view-list').classList.remove('active');
    renderProjects();
  });

  document.getElementById('view-list').addEventListener('click', () => {
    state.view = 'list';
    document.getElementById('view-list').classList.add('active');
    document.getElementById('view-grid').classList.remove('active');
    renderProjects();
  });

  document.getElementById('btn-theme').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('btn-check-update').addEventListener('click', async () => {
    const btn = document.getElementById('btn-check-update');
    btn.disabled = true;
    btn.textContent = 'A verificar...';
    try {
      const verRes = await fetch('/api/version');
      let versionMsg = 'Versão local verificada';
      if (verRes.ok) {
        const ver = await verRes.json();
        if (ver.releaseAvailable && ver.latestReleaseUrl) {
          versionMsg = `Nova Release v${ver.latestReleaseTag} disponível no GitHub`;
          window.open(ver.latestReleaseUrl, '_blank', 'noopener,noreferrer');
        } else if (ver.updateAvailable) {
          const updRes = await fetch('/api/self-update', { method: 'POST' });
          const upd = updRes.ok ? await updRes.json() : {};
          versionMsg = `NAUVOO v${upd.currentVersion || ver.currentVersion} atualizado (${upd.localCommit || ver.remoteCommit})`;
        } else {
          versionMsg = `NAUVOO v${ver.currentVersion}${ver.localCommit ? ` (${ver.localCommit})` : ''} já está na versão mais recente`;
        }
      }
      await loadProjectsFromServer(true);
      await syncAllAccounts(true);
      render();
      showToast(`${versionMsg}. Repositórios Git verificados.`);
    } catch {
      showToast('Não foi possível verificar atualizações neste momento.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Atualizar NAUVOO';
    }
  });

  document.getElementById('btn-sync-toggle').addEventListener('click', () => {
    document.getElementById('sync-bar').classList.toggle('hidden');
  });

  document.getElementById('btn-refresh').addEventListener('click', async () => {
    const btn = document.getElementById('btn-refresh');
    btn.disabled = true;
    btn.textContent = 'A atualizar...';
    try {
      await loadProjectsFromServer(true);
      await syncAllAccounts(false);
    } catch {
      showToast('Catálogo local atualizado (GitHub indisponível).');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Atualizar todos';
    }
  });

  document.getElementById('btn-reset-filters').addEventListener('click', () => {
    state.category = 'Todos os aplicativos';
    state.statusFilter = 'Todos';
    state.search = '';
    document.getElementById('search-input').value = '';
    document.getElementById('status-filter').value = 'Todos';
    render();
  });

  document.getElementById('nav-apps').addEventListener('click', () => {
    state.activeTab = 'apps';
    state.category = 'Todos os aplicativos';
    document.getElementById('nav-apps').classList.add('active');
    document.getElementById('nav-packages').classList.remove('active');
    document.getElementById('status-filter').classList.remove('hidden');
    render();
  });

  document.getElementById('nav-packages').addEventListener('click', () => {
    state.activeTab = 'packages';
    state.category = 'Todos os aplicativos';
    document.getElementById('nav-packages').classList.add('active');
    document.getElementById('nav-apps').classList.remove('active');
    document.getElementById('status-filter').classList.add('hidden');
    render();
  });

  document.getElementById('btn-new-project').addEventListener('click', openProjectModalForCreate);
  document.getElementById('btn-settings').addEventListener('click', openSettingsModal);
  document.getElementById('nav-didactic').addEventListener('click', () => toggleModal('didactic-modal', true));
  document.getElementById('toast-close').addEventListener('click', () => {
    document.getElementById('launcher-toast').classList.add('hidden');
  });

  document.querySelectorAll('[data-close-drawer]').forEach((el) => el.addEventListener('click', closeDrawer));
  document.querySelectorAll('[data-close-modal]').forEach((el) => el.addEventListener('click', () => toggleModal('project-modal', false)));
  document.querySelectorAll('[data-close-didactic]').forEach((el) => el.addEventListener('click', () => toggleModal('didactic-modal', false)));
  document.querySelectorAll('[data-close-settings]').forEach((el) => el.addEventListener('click', () => toggleModal('settings-modal', false)));

  document.getElementById('add-account-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('new-account-input');
    const account = input.value.trim().replace(/^@/, '');
    if (!account) return;
    if (!state.accounts.includes(account)) {
      state.accounts.push(account);
      savePreferences();
      renderAccountsSettings();
    }
    input.value = '';
    try {
      await syncGitHubRepos(account, false);
    } catch (err) {
      showToast(err.message || `Não foi possível sincronizar "@${account}".`);
    }
  });

  document.getElementById('pref-autosync').addEventListener('change', (e) => {
    state.autoSync = Boolean(e.target.checked);
    savePreferences();
    showToast(state.autoSync ? 'Sincronização automática ativada.' : 'Sincronização automática desativada.');
  });

  document.getElementById('btn-copy-gh-login').addEventListener('click', async () => {
    await navigator.clipboard?.writeText('gh auth login');
    showToast('Comando "gh auth login" copiado para a área de transferência.');
  });

  document.getElementById('btn-unhide-all').addEventListener('click', () => {
    state.hiddenIds.clear();
    savePreferences();
    if (state.statusFilter === 'Ocultos') {
      state.statusFilter = 'Todos';
      document.getElementById('status-filter').value = 'Todos';
    }
    render();
    showToast('Todas as aplicações ocultas foram reexibidas.');
  });

  document.getElementById('import-json-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('Formato inválido.');
      state.projects = parsed;
      saveProjects(state.projects);
      render();
      showToast(`${parsed.length} projetos importados de "${file.name}".`);
    } catch {
      showToast('Ficheiro JSON inválido para importação.');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('btn-reset-catalog').addEventListener('click', () => {
    state.projects = [...INITIAL_PROJECTS];
    state.hiddenIds.clear();
    saveProjects(state.projects);
    savePreferences();
    render();
    showToast('Catálogo inicial reposto.');
  });

  document.getElementById('proj-repo').addEventListener('input', (e) => {
    const downloadInput = document.getElementById('proj-download');
    if (!downloadInput.value.trim()) {
      const autoDownload = buildGitHubDownloadUrl(e.target.value, 'main');
      if (autoDownload) downloadInput.placeholder = autoDownload;
    }
  });

  document.getElementById('new-project-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const repoUrl = form.repoUrl.value.trim();
    const downloadUrl = form.downloadUrl.value.trim() || buildGitHubDownloadUrl(repoUrl, 'main');
    const stack = form.stack.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const packages = (form.packages?.value || '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const atIdx = entry.lastIndexOf('@');
        const name = atIdx > 0 ? entry.slice(0, atIdx) : entry;
        const version = atIdx > 0 ? entry.slice(atIdx + 1) : 'latest';
        return { name, version, kind: 'Package', url: '' };
      });

    const existing = state.editingProjectId
      ? state.projects.find((p) => p.id === state.editingProjectId)
      : null;

    const projectData = {
      ...(existing || {}),
      id: existing ? existing.id : `custom-${Date.now()}`,
      name: form.name.value.trim(),
      author: form.author.value.trim() || 'Jorge Massi',
      version: form.version.value.trim() || '1.0.0',
      accentColor: existing?.accentColor || '#4f6ef7',
      tagline: form.tagline.value.trim(),
      description: form.tagline.value.trim(),
      category: form.category.value,
      status: form.status.value,
      isOurs: form.category.value === 'Nossos Projetos',
      stack: stack.length ? stack : ['Aplicação'],
      packages,
      repoUrl,
      openUrl: form.openUrl.value.trim() || repoUrl,
      downloadUrl,
      defaultBranch: existing?.defaultBranch || 'main',
      localPath: form.localPath.value.trim(),
      stars: existing?.stars ?? null,
      quickStart: existing?.quickStart?.length ? existing.quickStart : repoUrl ? [`git clone ${repoUrl}.git`] : [],
      didacticNotes: existing?.didacticNotes || 'Adicionado manualmente através do NAUVOO Launcher.'
    };

    if (existing) {
      state.projects = state.projects.map((p) => (p.id === existing.id ? projectData : p));
      showToast(`"${projectData.name}" atualizado.`);
    } else {
      state.projects = [projectData, ...state.projects];
      showToast(`"${projectData.name}" adicionado ao NAUVOO.`);
    }

    state.editingProjectId = null;
    saveProjects(state.projects);
    form.reset();
    toggleModal('project-modal', false);
    render();
  });

  document.getElementById('github-sync-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('github-username').value.trim();
    const btn = document.getElementById('btn-sync-github');
    btn.disabled = true;
    btn.textContent = 'A sincronizar...';

    try {
      await syncGitHubRepos(username, false);
    } catch (err) {
      showToast(err.message || 'Falha ao sincronizar com o GitHub.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sincronizar';
    }
  });

  document.getElementById('btn-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.projects, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nauvoo-projects.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Catálogo exportado para nauvoo-projects.json.');
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey && e.key.toLowerCase() === 'k') || (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA')) {
      e.preventDefault();
      document.getElementById('search-input').focus();
    } else if (e.key === 'Escape') {
      closeDrawer();
      toggleModal('project-modal', false);
      toggleModal('didactic-modal', false);
      toggleModal('settings-modal', false);
    }
  });
}

initTheme();
setupEvents();
render();
loadProjectsFromServer();
