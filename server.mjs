import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { INITIAL_PROJECTS } from './src/data/projects.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 4173);
const SCRATCH_ROOT = path.resolve(__dirname, '..');
const SOURCE_REPO_DIR = process.env.NAUVOO_REPO_DIR
  ? path.resolve(process.env.NAUVOO_REPO_DIR)
  : fs.existsSync(path.join(__dirname, '.git'))
    ? __dirname
    : path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'NAUVOO');
const DATA_DIR = process.env.NAUVOO_DATA_DIR
  ? path.resolve(process.env.NAUVOO_DATA_DIR)
  : path.join(__dirname, 'data');
const CUSTOM_PROJECTS_FILE = path.join(DATA_DIR, 'custom-projects.json');
const PREFERENCES_FILE = path.join(DATA_DIR, 'preferences.json');

const DEFAULT_PREFERENCES = {
  accounts: ['JorgeMassi'],
  autoSync: true,
  hiddenIds: [],
  theme: 'dark',
  view: 'grid'
};

export function readPreferences() {
  try {
    if (!fs.existsSync(PREFERENCES_FILE)) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(fs.readFileSync(PREFERENCES_FILE, 'utf8'));
    return {
      ...DEFAULT_PREFERENCES,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
      accounts: Array.isArray(parsed?.accounts) && parsed.accounts.length > 0 ? parsed.accounts : ['JorgeMassi'],
      hiddenIds: Array.isArray(parsed?.hiddenIds) ? parsed.hiddenIds : []
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function writePreferences(prefs) {
  fs.mkdirSync(path.dirname(PREFERENCES_FILE), { recursive: true });
  const merged = { ...readPreferences(), ...(prefs || {}) };
  fs.writeFileSync(PREFERENCES_FILE, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

export function resolveSafePath(rootDir, requestUrl) {
  const cleanUrl = (requestUrl || '/').split('?')[0].split('#')[0];
  const relative = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
  const resolved = path.resolve(rootDir, relative);
  const rootResolved = path.resolve(rootDir);
  if (!resolved.startsWith(rootResolved + path.sep) && resolved !== rootResolved) {
    return null;
  }
  return resolved;
}

export function resolveSafeLocalProjectPath(localPath) {
  if (!localPath || typeof localPath !== 'string') return null;
  const resolved = path.resolve(localPath);
  if (!resolved.startsWith(SCRATCH_ROOT + path.sep) && resolved !== SCRATCH_ROOT) {
    return null;
  }
  return resolved;
}

export function scanLocalProjectPackages(localPath) {
  const safeDir = resolveSafeLocalProjectPath(localPath);
  if (!safeDir || !fs.existsSync(safeDir)) return [];

  const detected = [];

  // 1. package.json (Node / npm)
  const pkgJsonPath = path.join(safeDir, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      const addDeps = (deps, kind) => {
        if (!deps || typeof deps !== 'object') return;
        for (const [name, version] of Object.entries(deps)) {
          detected.push({
            name,
            version: String(version),
            kind,
            url: `https://www.npmjs.com/package/${encodeURIComponent(name)}`
          });
        }
      };
      addDeps(pkg.dependencies, 'npm dependency');
      addDeps(pkg.devDependencies, 'npm devDependency');
    } catch {
      // Ignora JSON inválido
    }
  }

  // 2. external-repos.json (ia-helpers)
  const extReposPath = path.join(safeDir, 'external-repos.json');
  if (fs.existsSync(extReposPath)) {
    try {
      const ext = JSON.parse(fs.readFileSync(extReposPath, 'utf8'));
      if (Array.isArray(ext.repositories)) {
        for (const repo of ext.repositories) {
          detected.push({
            name: repo.repo || repo.id,
            version: 'main',
            kind: 'GitHub Repo',
            url: repo.url || ''
          });
        }
      }
    } catch {
      // Ignora JSON inválido
    }
  }

  // 3. .csproj (.NET NuGet)
  try {
    const entries = fs.readdirSync(safeDir);
    for (const file of entries) {
      if (!file.endsWith('.csproj')) continue;
      const xml = fs.readFileSync(path.join(safeDir, file), 'utf8');
      const regex = /<PackageReference\s+Include="([^"]+)"(?:\s+Version="([^"]+)")?/gi;
      let match;
      while ((match = regex.exec(xml)) !== null) {
        detected.push({
          name: match[1],
          version: match[2] || 'latest',
          kind: 'NuGet',
          url: `https://www.nuget.org/packages/${encodeURIComponent(match[1])}`
        });
      }
    }
  } catch {
    // Ignora erros de leitura
  }

  // 4. pom.xml (Java Maven)
  const pomPath = path.join(safeDir, 'pom.xml');
  if (fs.existsSync(pomPath)) {
    try {
      const xml = fs.readFileSync(pomPath, 'utf8');
      const depRegex = /<dependency>[\s\S]*?<artifactId>([^<]+)<\/artifactId>(?:[\s\S]*?<version>([^<]+)<\/version>)?[\s\S]*?<\/dependency>/gi;
      let match;
      while ((match = depRegex.exec(xml)) !== null) {
        detected.push({
          name: match[1].trim(),
          version: (match[2] || 'managed').trim(),
          kind: 'Maven',
          url: ''
        });
      }
    } catch {
      // Ignora erros de leitura
    }
  }

  return detected;
}

function mergePackages(manualPackages, detectedPackages) {
  const byName = new Map();
  for (const pkg of [...(manualPackages || []), ...(detectedPackages || [])]) {
    if (pkg && pkg.name && !byName.has(pkg.name)) {
      byName.set(pkg.name, pkg);
    }
  }
  return Array.from(byName.values());
}

const pkgScanCache = new Map();

function getCachedLocalPackages(localPath) {
  const now = Date.now();
  const cached = pkgScanCache.get(localPath);
  if (cached && now - cached.ts < 15000) return cached.pkgs;
  const pkgs = scanLocalProjectPackages(localPath);
  pkgScanCache.set(localPath, { ts: now, pkgs });
  return pkgs;
}

function discoverLocalScratchProjects(existingProjects) {
  if (!fs.existsSync(SCRATCH_ROOT)) return [];
  const existingPaths = new Set(
    existingProjects
      .filter((p) => p.localPath)
      .map((p) => path.resolve(p.localPath).toLowerCase())
  );
  const discovered = [];
  try {
    const entries = fs.readdirSync(SCRATCH_ROOT, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const fullDir = path.join(SCRATCH_ROOT, entry.name);
      if (existingPaths.has(fullDir.toLowerCase())) continue;

      let version = '1.0.0';
      let tagline = `Projeto local encontrado em ${entry.name}.`;
      const stack = ['Local'];
      const pkgPath = path.join(fullDir, 'package.json');
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
          if (pkg.version) version = String(pkg.version);
          if (pkg.description) tagline = String(pkg.description);
          stack.push('Node.js');
        } catch { /* ignore */ }
      }

      const id = `local-${entry.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`;
      discovered.push({
        id,
        name: entry.name,
        author: 'Jorge Massi',
        version,
        accentColor: '#10b981',
        tagline,
        description: tagline,
        category: 'Nossos Projetos',
        status: 'Instalado',
        isOurs: true,
        stack,
        repoUrl: '',
        openUrl: '',
        downloadUrl: `/api/download?id=${encodeURIComponent(id)}`,
        defaultBranch: 'main',
        localPath: fullDir.replace(/\\/g, '/'),
        stars: null,
        packages: getCachedLocalPackages(fullDir),
        quickStart: [`cd ${fullDir.replace(/\\/g, '/')}`],
        didacticNotes: `Detetado automaticamente na pasta ${SCRATCH_ROOT}.`
      });
    }
  } catch { /* ignore */ }
  return discovered;
}

export function readAllProjects() {
  try {
    let base = [...INITIAL_PROJECTS];
    if (fs.existsSync(CUSTOM_PROJECTS_FILE)) {
      const raw = fs.readFileSync(CUSTOM_PROJECTS_FILE, 'utf8');
      const custom = JSON.parse(raw);
      if (Array.isArray(custom) && custom.length > 0) base = custom;
    }
    const discovered = discoverLocalScratchProjects(base);
    base = [...base, ...discovered];
    return base.map((project) => {
      let next = project;
      if (next.id === 'nauvoo-hub') {
        next = { ...next, version: getLocalPackageVersion() };
      }
      if (!next.localPath) return next;
      const safeDir = resolveSafeLocalProjectPath(next.localPath);
      if (safeDir) {
        const localPkgPath = path.join(safeDir, 'package.json');
        if (fs.existsSync(localPkgPath)) {
          try {
            const localPkg = JSON.parse(fs.readFileSync(localPkgPath, 'utf8'));
            if (localPkg?.version) next = { ...next, version: String(localPkg.version) };
          } catch {
            // Ignora JSON inválido
          }
        }
      }
      const detected = getCachedLocalPackages(next.localPath);
      if (detected.length === 0) return next;
      return {
        ...next,
        packages: mergePackages(next.packages, detected)
      };
    });
  } catch {
    return [...INITIAL_PROJECTS];
  }
}

export function writeAllProjects(projects) {
  fs.mkdirSync(path.dirname(CUSTOM_PROJECTS_FILE), { recursive: true });
  fs.writeFileSync(CUSTOM_PROJECTS_FILE, JSON.stringify(projects, null, 2), 'utf8');
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache'
  });
  res.end(JSON.stringify(payload));
}

function handleLocalDownload(res, projectId) {
  const projects = readAllProjects();
  const project = projects.find((p) => p.id === projectId);
  if (!project || !project.localPath) {
    sendJson(res, 404, { error: 'Projeto local não encontrado.' });
    return;
  }

  const safeDir = resolveSafeLocalProjectPath(project.localPath);
  if (!safeDir || !fs.existsSync(safeDir)) {
    sendJson(res, 403, { error: 'Caminho local inválido ou inacessível.' });
    return;
  }

  const safeName = (project.name || 'projeto').replace(/[^a-zA-Z0-9_-]+/g, '-');
  const tmpZip = path.join(os.tmpdir(), `nauvoo-${safeName}-${Date.now()}.zip`);

  execFile(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Get-ChildItem -LiteralPath '${safeDir.replace(/'/g, "''")}' -Force | Where-Object { $_.Name -notin @('node_modules', '.git', 'dist') } | Compress-Archive -DestinationPath '${tmpZip.replace(/'/g, "''")}' -Force`
    ],
    { timeout: 30000 },
    (err) => {
      if (err || !fs.existsSync(tmpZip)) {
        fs.unlink(tmpZip, () => {});
        sendJson(res, 500, { error: 'Falha ao gerar arquivo .zip local.' });
        return;
      }

      const cleanup = () => fs.unlink(tmpZip, () => {});
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeName}.zip"`
      });
      const stream = fs.createReadStream(tmpZip);
      stream.on('error', () => {
        cleanup();
        if (!res.headersSent) sendJson(res, 500, { error: 'Erro ao ler .zip.' });
        else res.destroy();
      });
      res.on('close', cleanup);
      stream.pipe(res);
    }
  );
}

function findGhExecutable() {
  const candidates = [
    'C:\\Program Files\\GitHub CLI\\gh.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'GitHub CLI', 'gh.exe'),
    'gh'
  ];
  for (const c of candidates) {
    if (c === 'gh' || fs.existsSync(c)) return c;
  }
  return null;
}

const REPO_NOTES = {
  NexOps: 'Plataforma de gestão operacional, fluxos de trabalho e automação NexOps.',
  'roci-pack-tailscale': 'Pacote Roci para estado e gestão de rede VPN Tailscale.',
  'roci-pack-secretaria-uatlantica': 'Pacote Roci para integração com serviços da Secretaria da UAtlântica.',
  'roci-pack-nexops': 'Pacote Roci para consulta e ações rápidas ligadas ao NexOps.',
  'roci-pack-mail-outlook': 'Pacote Roci para leitura e triagem de e-mails no Outlook.',
  'roci-pack-liveup': 'Pacote Roci para monitorização e atualizações em tempo real (LiveUp).',
  'roci-pack-calendar': 'Pacote Roci para agenda, eventos e lembretes de calendário.',
  'roci-pack-whatsapp': 'Pacote Roci para mensagens e notificações via WhatsApp.',
  'roci-pack-teams': 'Pacote Roci para integração com equipas e chats do Microsoft Teams.'
};

function buildRepoNote(repo) {
  if (repo.description && repo.description.trim()) {
    return repo.description.trim();
  }
  if (REPO_NOTES[repo.name]) {
    return REPO_NOTES[repo.name];
  }
  if (repo.name.startsWith('roci-pack-')) {
    const feature = repo.name.replace(/^roci-pack-/, '').replace(/-/g, ' ');
    return `Pacote Roci para integração e automação com ${feature}.`;
  }
  const lang = repo.primaryLanguage?.name;
  return lang
    ? `Projeto ${repo.name} desenvolvido em ${lang} (${repo.isPrivate ? 'privado' : 'público'}).`
    : `Repositório ${repo.isPrivate ? 'privado' : 'público'} de JorgeMassi no GitHub.`;
}

function handleGitHubCliRepos(res, username) {
  const safeUser = (username || 'JorgeMassi').replace(/[^a-zA-Z0-9-]/g, '');
  const ghExe = findGhExecutable();
  if (!ghExe) {
    sendJson(res, 404, { error: 'GitHub CLI não encontrado.' });
    return;
  }

  execFile(
    ghExe,
    [
      'repo',
      'list',
      safeUser,
      '--limit',
      '200',
      '--json',
      'name,description,url,isPrivate,primaryLanguage,stargazerCount,defaultBranchRef,latestRelease,pushedAt'
    ],
    { timeout: 10000 },
    (err, stdout) => {
      if (err || !stdout) {
        sendJson(res, 502, { error: 'Falha ao consultar repositórios via gh CLI.' });
        return;
      }
      try {
        const repos = JSON.parse(stdout);
        const mapped = repos.map((r) => {
          const branch = r.defaultBranchRef?.name || 'main';
          const lang = r.primaryLanguage?.name || (r.isPrivate ? 'Privado' : 'GitHub');
          const isPack = r.name.startsWith('roci-pack-');
          const note = buildRepoNote(r);
          const releaseTag = r.latestRelease?.tagName ? r.latestRelease.tagName.replace(/^v/i, '') : '';
          const realVersion = releaseTag || (r.pushedAt ? r.pushedAt.slice(0, 10) : '1.0.0');
          return {
            id: `gh-${safeUser}-${r.name}`,
            name: r.name,
            author: safeUser,
            version: realVersion,
            accentColor: isPack ? '#8b5cf6' : r.isPrivate ? '#4f6ef7' : '#10b981',
            tagline: note,
            description: note,
            category: 'Nossos Projetos',
            status: 'Disponível',
            isOurs: true,
            stack: [lang, r.isPrivate ? 'Privado' : 'Público'],
            repoUrl: r.url,
            openUrl: r.url,
            downloadUrl: `${r.url}/archive/refs/heads/${encodeURIComponent(branch)}.zip`,
            defaultBranch: branch,
            localPath: '',
            stars: typeof r.stargazerCount === 'number' ? r.stargazerCount : null,
            packages: [],
            quickStart: [`git clone ${r.url}.git`, `cd ${r.name}`],
            didacticNotes: `Sincronizado via GitHub CLI (${safeUser}/${r.name}, branch ${branch}).`
          };
        });
        sendJson(res, 200, mapped);
      } catch {
        sendJson(res, 500, { error: 'Resposta inválida do GitHub CLI.' });
      }
    }
  );
}

function getLocalPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

const INSTALLED_PROGRAM_REGISTRY_PATHS = [
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
];
const MIN_PREFIX_MATCH_LENGTH = 4;

function normalizeAppName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function listInstalledPrograms() {
  if (process.platform !== 'win32') {
    return [];
  }
  const paths = INSTALLED_PROGRAM_REGISTRY_PATHS.map((registryPath) => `'${registryPath}'`).join(',');
  const script = `Get-ItemProperty -Path ${paths} -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object DisplayName, InstallLocation | ConvertTo-Json -Compress`;
  const result = await execAsync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], __dirname);
  if (!result.ok || !result.stdout) {
    return [];
  }
  try {
    const parsed = JSON.parse(result.stdout);
    return (Array.isArray(parsed) ? parsed : [parsed]).map((item) => ({
      name: item.DisplayName || '',
      location: item.InstallLocation || ''
    }));
  } catch {
    return [];
  }
}

export function detectInstalledApps(projects, installedPrograms, pathExists = fs.existsSync) {
  const programKeys = installedPrograms
    .map((program) => normalizeAppName(program.name))
    .filter(Boolean);

  return projects.map((project) => {
    const key = normalizeAppName(project.name);
    const matchedProgram = key
      ? programKeys.find((programKey) => programKey === key
        || (key.length >= MIN_PREFIX_MATCH_LENGTH && programKey.startsWith(key)))
      : undefined;
    const hasLocalFolder = Boolean(project.localPath) && pathExists(project.localPath);

    return {
      id: project.id,
      name: project.name,
      installed: Boolean(matchedProgram),
      hasLocalFolder
    };
  });
}

async function handleInstalledCheck(res) {
  const installedPrograms = await listInstalledPrograms();
  sendJson(res, 200, detectInstalledApps(readAllProjects(), installedPrograms));
}

function execAsync(cmd, args, cwd) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: 12000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: (stdout || '').trim(), stderr: (stderr || '').trim() });
    });
  });
}

async function handleVersionCheck(res) {
  const currentVersion = getLocalPackageVersion();
  const hasGit = fs.existsSync(path.join(SOURCE_REPO_DIR, '.git'));
  let localCommit = '';
  let remoteCommit = '';
  let updateAvailable = false;
  let latestReleaseTag = '';
  let latestReleaseUrl = '';
  let releaseAvailable = false;

  if (hasGit) {
    const localRes = await execAsync('git', ['rev-parse', '--short', 'HEAD'], SOURCE_REPO_DIR);
    localCommit = localRes.ok ? localRes.stdout : '';

    const remoteRes = await execAsync('git', ['ls-remote', 'origin', 'refs/heads/main'], SOURCE_REPO_DIR);
    if (remoteRes.ok && remoteRes.stdout) {
      remoteCommit = remoteRes.stdout.split(/\s+/)[0].slice(0, 7);
      if (localCommit && remoteCommit && localCommit !== remoteCommit) {
        updateAvailable = true;
      }
    }
  }

  const ghExe = findGhExecutable();
  if (ghExe) {
    const relRes = await execAsync(ghExe, ['release', 'view', '--repo', 'JorgeMassi/NAUVOO', '--json', 'tagName,url'], SOURCE_REPO_DIR);
    if (relRes.ok && relRes.stdout) {
      try {
        const rel = JSON.parse(relRes.stdout);
        latestReleaseTag = (rel.tagName || '').replace(/^v/i, '');
        latestReleaseUrl = rel.url || '';
        if (latestReleaseTag && latestReleaseTag !== currentVersion) {
          releaseAvailable = true;
        }
      } catch { /* ignore */ }
    }
  }

  sendJson(res, 200, {
    currentVersion,
    localCommit,
    remoteCommit,
    updateAvailable,
    latestReleaseTag,
    latestReleaseUrl,
    releaseAvailable
  });
}

function handleOpenLocal(res, projectId, mode) {
  const projects = readAllProjects();
  const project = projects.find((p) => p.id === projectId);
  if (!project || !project.localPath) {
    sendJson(res, 404, { error: 'Projeto local não encontrado.' });
    return;
  }
  const safeDir = resolveSafeLocalProjectPath(project.localPath);
  if (!safeDir || !fs.existsSync(safeDir)) {
    sendJson(res, 403, { error: 'Caminho local inválido ou inacessível.' });
    return;
  }

  if (mode === 'vscode') {
    const codeCandidates = [
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd'),
      'C:\\Program Files\\Microsoft VS Code\\bin\\code.cmd'
    ];
    const codeBin = codeCandidates.find((c) => fs.existsSync(c));
    if (codeBin) {
      execFile('cmd.exe', ['/c', codeBin, safeDir], { timeout: 5000 }, () => {});
      sendJson(res, 200, { ok: true, mode: 'vscode' });
      return;
    }
  }

  execFile('explorer.exe', [safeDir], { timeout: 5000 }, () => {});
  sendJson(res, 200, { ok: true, mode: 'explorer' });
}

async function handleSelfUpdate(res) {
  const currentVersion = getLocalPackageVersion();
  const hasGit = fs.existsSync(path.join(SOURCE_REPO_DIR, '.git'));
  if (!hasGit) {
    sendJson(res, 200, {
      updated: false,
      currentVersion,
      message: 'Repositório fonte local não encontrado.'
    });
    return;
  }

  const pullRes = await execAsync('git', ['pull', '--ff-only', 'origin', 'main'], SOURCE_REPO_DIR);
  const headRes = await execAsync('git', ['rev-parse', '--short', 'HEAD'], SOURCE_REPO_DIR);
  sendJson(res, 200, {
    updated: pullRes.ok,
    currentVersion: getLocalPackageVersion(),
    localCommit: headRes.ok ? headRes.stdout : '',
    output: pullRes.stdout || pullRes.stderr || 'Atualização concluída.'
  });
}

function readJsonBody(req, res, maxBytes, onValid) {
  let body = '';
  let aborted = false;
  req.on('data', (chunk) => {
    if (aborted) return;
    body += chunk;
    if (body.length > maxBytes) {
      aborted = true;
      sendJson(res, 413, { error: 'Payload demasiado grande.' });
      req.destroy();
    }
  });
  req.on('end', () => {
    if (aborted) return;
    try {
      onValid(JSON.parse(body));
    } catch {
      sendJson(res, 400, { error: 'JSON inválido.' });
    }
  });
}

export function createServer(rootDir = __dirname) {
  return http.createServer((req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');

    if (urlObj.pathname === '/api/preferences' && req.method === 'GET') {
      sendJson(res, 200, readPreferences());
      return;
    }

    if (urlObj.pathname === '/api/preferences' && req.method === 'POST') {
      readJsonBody(req, res, 256 * 1024, (parsed) => {
        const saved = writePreferences(parsed);
        sendJson(res, 200, saved);
      });
      return;
    }

    if (urlObj.pathname === '/api/github/status' && req.method === 'GET') {
      const ghExe = findGhExecutable();
      if (!ghExe) {
        sendJson(res, 200, { installed: false, output: 'GitHub CLI (gh) não instalado.' });
        return;
      }
      execAsync(ghExe, ['auth', 'status'], __dirname).then((result) => {
        sendJson(res, 200, {
          installed: true,
          authenticated: result.ok,
          output: result.stdout || result.stderr || 'Sessão ativa.'
        });
      });
      return;
    }

    if (urlObj.pathname === '/api/version' && req.method === 'GET') {
      handleVersionCheck(res);
      return;
    }

    if (urlObj.pathname === '/api/self-update' && req.method === 'POST') {
      handleSelfUpdate(res);
      return;
    }

    if (urlObj.pathname === '/api/github/repos' && req.method === 'GET') {
      const user = urlObj.searchParams.get('user') || 'JorgeMassi';
      handleGitHubCliRepos(res, user);
      return;
    }

    if (urlObj.pathname === '/api/projects' && req.method === 'GET') {
      sendJson(res, 200, readAllProjects());
      return;
    }

    if (urlObj.pathname === '/api/projects' && req.method === 'POST') {
      readJsonBody(req, res, 1024 * 1024, (parsed) => {
        if (!Array.isArray(parsed) || parsed.some((p) => !p || typeof p.id !== 'string' || typeof p.name !== 'string')) {
          sendJson(res, 400, { error: 'Formato inválido: cada projeto requer id e name.' });
          return;
        }
        writeAllProjects(parsed);
        sendJson(res, 200, { ok: true, count: parsed.length });
      });
      return;
    }

    if (urlObj.pathname === '/api/installed' && req.method === 'GET') {
      handleInstalledCheck(res);
      return;
    }

    if (urlObj.pathname === '/api/download' && req.method === 'GET') {
      const id = urlObj.searchParams.get('id') || '';
      handleLocalDownload(res, id);
      return;
    }

    if (urlObj.pathname === '/api/open-local' && req.method === 'POST') {
      readJsonBody(req, res, 16 * 1024, (parsed) => {
        handleOpenLocal(res, String(parsed?.id || ''), String(parsed?.mode || 'explorer'));
      });
      return;
    }

    const filePath = resolveSafePath(rootDir, req.url);
    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Acesso negado');
      return;
    }

    fs.readFile(filePath, (err, content) => {
      if (err) {
        if (err.code === 'ENOENT') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Ficheiro não encontrado');
          return;
        }
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Erro interno do servidor');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(content);
    });
  });
}

if (process.argv[1] === __filename) {
  const server = createServer(__dirname);
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`NAUVOO ativo localmente em http://localhost:${PORT}`);
  });
}
