/**
 * Catálogo inicial de projetos do NAUVOO.
 * Cada entrada segue um contrato tipado e didático para facilitar
 * a adição manual, exportação JSON ou sincronização via GitHub API.
 */

export const INITIAL_PROJECTS = [
  {
    id: 'nauvoo-hub',
    name: 'NAUVOO',
    author: 'Jorge Massi',
    version: '1.1.0',
    accentColor: '#3b82f6',
    tagline: 'Hub central local de projetos, repositórios e descargas.',
    description:
      'Aplicação desktop e web local para centralizar todos os projetos criados pela equipa, com links diretos para o repositório, abertura rápida, descarga direta em .zip e guia arquitetural interativo.',
    category: 'Nossos Projetos',
    status: 'Instalado',
    isOurs: true,
    stack: ['HTML5', 'CSS3', 'ES Modules', 'Electron'],
    repoUrl: 'https://github.com/JorgeMassi/NAUVOO',
    openUrl: 'http://localhost:4173',
    downloadUrl: '/api/download?id=nauvoo-hub',
    defaultBranch: 'main',
    localPath: 'C:/Users/massi/.gemini/antigravity/scratch/NAUVOO',
    stars: null,
    packages: [
      { name: 'electron', version: '^45.8.2', kind: 'npm devDependency', url: 'https://www.npmjs.com/package/electron' },
      { name: 'electron-builder', version: '^26.18.0', kind: 'npm devDependency', url: 'https://www.npmjs.com/package/electron-builder' },
      { name: 'node:http / node:fs', version: 'v22+', kind: 'Node.js Core', url: 'https://nodejs.org/api/http.html' }
    ],
    quickStart: [
      'cd C:/Users/massi/.gemini/antigravity/scratch/NAUVOO',
      'npm run app'
    ],
    didacticNotes:
      'Arquitetura modular sem dependências no frontend: separação entre catálogo (src/data/projects.js), utilitários GitHub (src/utils/github.js), servidor local (server.mjs) e wrapper desktop (electron/main.cjs).'
  },
  {
    id: 'ia-helpers',
    name: 'ia-helpers',
    author: 'Jorge Massi',
    version: '1.2.0',
    accentColor: '#8b5cf6',
    tagline: 'Helpers, plugins e instaladores para ferramentas de IA.',
    description:
      'Repositório com configurações, plugins e scripts de instalação automatizada (PowerShell e Bash) para Claude, Codex, Gemini e fluxos de trabalho assistidos por IA.',
    category: 'Nossos Projetos',
    status: 'Instalado',
    isOurs: true,
    stack: ['PowerShell', 'Bash', 'JSON', 'AI Skills'],
    repoUrl: 'https://github.com/JorgeMassi/ia-helpers',
    openUrl: 'https://github.com/JorgeMassi/ia-helpers',
    downloadUrl: 'https://github.com/JorgeMassi/ia-helpers/archive/refs/heads/main.zip',
    defaultBranch: 'main',
    localPath: 'C:/Users/massi/.gemini/antigravity/scratch/ia-helpers',
    stars: null,
    packages: [
      { name: 'ruvnet/ruflo', version: 'main', kind: 'GitHub / MCP', url: 'https://github.com/ruvnet/ruflo' },
      { name: 'heydamir/unslop', version: 'main', kind: 'GitHub Skill', url: 'https://github.com/heydamir/unslop' },
      { name: 'google/elephant-goldfish-model', version: 'main', kind: 'GitHub Plugin', url: 'https://github.com/google/elephant-goldfish-model' }
    ],
    quickStart: [
      'git clone https://github.com/JorgeMassi/ia-helpers.git',
      'cd ia-helpers',
      './install.ps1'
    ],
    didacticNotes:
      'Detetado automaticamente no diretório scratch com remote configurado para github.com/JorgeMassi/ia-helpers.git.'
  },
  {
    id: 'library-system',
    name: 'library-system',
    author: 'Jorge Massi',
    version: '0.9.0',
    accentColor: '#ef4444',
    tagline: 'Sistema de gestão de biblioteca com scripts locais.',
    description:
      'Projeto local estruturado com diretórios src/, bin/ e script de arranque run.ps1 para gestão de operações de biblioteca.',
    category: 'Nossos Projetos',
    status: 'Instalado',
    isOurs: true,
    stack: ['PowerShell', 'CLI', 'Backend'],
    repoUrl: '',
    openUrl: '',
    downloadUrl: '/api/download?id=library-system',
    defaultBranch: 'main',
    localPath: 'C:/Users/massi/.gemini/antigravity/scratch/library-system',
    stars: null,
    packages: [
      { name: 'com.library', version: '0.9.0', kind: 'Java Package (src/com)', url: '' },
      { name: 'run.ps1', version: '1.0', kind: 'PowerShell Runner', url: '' }
    ],
    quickStart: [
      'cd C:/Users/massi/.gemini/antigravity/scratch/library-system',
      './run.ps1'
    ],
    didacticNotes:
      'Projeto local pronto para descarga direta em .zip através do servidor NAUVOO.'
  },
  {
    id: 'ref-gitprofile',
    name: 'gitprofile',
    author: 'arifszn',
    version: '4.1.0',
    accentColor: '#10b981',
    tagline: 'Portfólio automático sincronizado com o perfil GitHub.',
    description:
      'Referência open-source com ~2.3k estrelas que cria automaticamente um portfólio completo e catálogo de projetos diretamente a partir dos dados do perfil GitHub.',
    category: 'Referências GitHub',
    status: 'Disponível',
    isOurs: false,
    stack: ['React', 'Next.js', 'Tailwind CSS'],
    repoUrl: 'https://github.com/arifszn/gitprofile',
    iconUrl: 'https://avatars.githubusercontent.com/arifszn?s=128',
    openUrl: 'https://github.com/arifszn/gitprofile',
    downloadUrl: 'https://github.com/arifszn/gitprofile/archive/refs/heads/main.zip',
    defaultBranch: 'main',
    localPath: '',
    stars: 2300,
    quickStart: [
      'git clone https://github.com/arifszn/gitprofile.git',
      'cd gitprofile && npm install && npm run dev'
    ],
    didacticNotes:
      'Base para aprender como consumir a API pública do GitHub e transformar metadados em cartões de portfólio.'
  },
  {
    id: 'ref-glance',
    name: 'glance',
    author: 'glanceapp',
    version: '0.7.0',
    accentColor: '#6366f1',
    tagline: 'Dashboard self-hosted para feeds, links e dev tools.',
    description:
      'Dashboard leve e auto-hospedável muito popular no GitHub para agregar repositórios, feeds RSS, estado de serviços e links rápidos num único ecrã.',
    category: 'Referências GitHub',
    status: 'Disponível',
    isOurs: false,
    stack: ['Go', 'HTML', 'YAML'],
    repoUrl: 'https://github.com/glanceapp/glance',
    iconUrl: 'https://avatars.githubusercontent.com/glanceapp?s=128',
    openUrl: 'https://github.com/glanceapp/glance',
    downloadUrl: 'https://github.com/glanceapp/glance/archive/refs/heads/main.zip',
    defaultBranch: 'main',
    localPath: '',
    stars: 15000,
    quickStart: [
      'git clone https://github.com/glanceapp/glance.git',
      'cd glance && docker compose up -d'
    ],
    didacticNotes:
      'Inspiração de arquitetura declarativa e alta densidade informativa limpa.'
  },
  {
    id: 'ref-dashy',
    name: 'dashy',
    author: 'lissy93',
    version: '3.1.0',
    accentColor: '#f59e0b',
    tagline: 'Dashboard pessoal para serviços, status e atalhos.',
    description:
      'Projeto open-source de referência para painéis de controlo pessoais e de equipa, com verificação de estado, pesquisa instantânea e atalhos de teclado.',
    category: 'Referências GitHub',
    status: 'Disponível',
    isOurs: false,
    stack: ['Vue.js', 'Docker', 'YAML'],
    repoUrl: 'https://github.com/lissy93/dashy',
    iconUrl: 'https://avatars.githubusercontent.com/lissy93?s=128',
    openUrl: 'https://github.com/lissy93/dashy',
    downloadUrl: 'https://github.com/lissy93/dashy/archive/refs/heads/master.zip',
    defaultBranch: 'master',
    localPath: '',
    stars: 18000,
    quickStart: [
      'git clone https://github.com/lissy93/dashy.git',
      'cd dashy && yarn && yarn dev'
    ],
    didacticNotes:
      'Referência de UX para pesquisa por atalho de teclado e organização por secções.'
  },
  {
    id: 'ref-nextjs-portfolio',
    name: 'nextjs-portfolio',
    author: 'vercel',
    version: '2.0.0',
    accentColor: '#ec4899',
    tagline: 'Template minimalista oficial da Vercel para showcase.',
    description:
      'Starter oficial focado em desempenho, SEO e simplicidade para listar projetos e documentação técnica usando Markdown/MDX.',
    category: 'Referências GitHub',
    status: 'Disponível',
    isOurs: false,
    stack: ['Next.js', 'React', 'MDX'],
    repoUrl: 'https://github.com/vercel/nextjs-portfolio-starter',
    iconUrl: 'https://avatars.githubusercontent.com/vercel?s=128',
    openUrl: 'https://github.com/vercel/nextjs-portfolio-starter',
    downloadUrl: 'https://github.com/vercel/nextjs-portfolio-starter/archive/refs/heads/main.zip',
    defaultBranch: 'main',
    localPath: '',
    stars: 700,
    quickStart: [
      'npx create-next-app@latest --example portfolio-starter',
      'npm run dev'
    ],
    didacticNotes:
      'Exemplo de minimalismo tipográfico e estrutura de dados enxuta.'
  }
];
