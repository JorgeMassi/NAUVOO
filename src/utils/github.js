/**
 * Utilitários para derivar URLs do GitHub (repositório e descarga .zip)
 * e sincronizar repositórios públicos via API REST do GitHub.
 */

/**
 * Extrai { owner, repo } de um URL GitHub válido.
 * @param {string} url
 * @returns {{ owner: string, repo: string } | null}
 */
export function parseGitHubRepoUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const cleaned = url.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  const match = cleaned.match(/^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

/**
 * Gera automaticamente o link de descarga direta (.zip) para um repositório GitHub.
 * @param {string} repoUrl
 * @param {string} branch
 * @returns {string}
 */
export function buildGitHubDownloadUrl(repoUrl, branch = 'main') {
  const parsed = parseGitHubRepoUrl(repoUrl);
  if (!parsed) return '';
  const safeBranch = (branch || 'main').trim();
  return `https://github.com/${parsed.owner}/${parsed.repo}/archive/refs/heads/${encodeURIComponent(safeBranch)}.zip`;
}

/**
 * Converte um objeto de repositório da API REST do GitHub para o formato do RAZOR.
 * @param {Record<string, any>} ghRepo
 * @returns {Record<string, any>}
 */
export function mapGitHubApiRepoToProject(ghRepo) {
  const branch = ghRepo.default_branch || 'main';
  const repoUrl = ghRepo.html_url || '';
  const openUrl = ghRepo.homepage && ghRepo.homepage.trim() ? ghRepo.homepage.trim() : repoUrl;
  const stack = [];
  if (ghRepo.language) stack.push(ghRepo.language);
  if (Array.isArray(ghRepo.topics)) {
    for (const topic of ghRepo.topics.slice(0, 3)) {
      if (!stack.includes(topic)) stack.push(topic);
    }
  }
  if (stack.length === 0) stack.push('GitHub');

  return {
    id: `gh-${ghRepo.id || ghRepo.name}`,
    name: ghRepo.name,
    tagline: ghRepo.description || 'Repositório sincronizado via GitHub API.',
    description:
      ghRepo.description ||
      `Repositório público de ${ghRepo.owner?.login || 'GitHub'} sincronizado automaticamente.`,
    category: 'GitHub Sync',
    status: ghRepo.archived ? 'Arquivado' : 'Ativo',
    isOurs: true,
    stack,
    repoUrl,
    openUrl,
    downloadUrl: buildGitHubDownloadUrl(repoUrl, branch),
    defaultBranch: branch,
    localPath: '',
    stars: typeof ghRepo.stargazers_count === 'number' ? ghRepo.stargazers_count : 0,
    quickStart: [
      `git clone ${ghRepo.clone_url || `${repoUrl}.git`}`,
      `cd ${ghRepo.name}`
    ],
    didacticNotes: `Sincronizado da API pública do GitHub (${ghRepo.full_name}). Branch principal: ${branch}.`
  };
}

/**
 * Procura repositórios públicos de um utilizador no GitHub.
 * @param {string} username
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function fetchGitHubUserRepos(username) {
  const trimmed = (username || '').trim();
  if (!trimmed) {
    throw new Error('Indique um nome de utilizador do GitHub válido.');
  }
  const endpoint = `https://api.github.com/users/${encodeURIComponent(trimmed)}/repos?sort=updated&per_page=30`;
  const response = await fetch(endpoint, {
    headers: { Accept: 'application/vnd.github+json' }
  });
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(`Utilizador "${trimmed}" não encontrado no GitHub.`);
    }
    throw new Error(`Erro ao consultar GitHub API (HTTP ${response.status}).`);
  }
  const repos = await response.json();
  if (!Array.isArray(repos)) return [];
  return repos.map(mapGitHubApiRepoToProject);
}
