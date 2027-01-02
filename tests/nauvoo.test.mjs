import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { INITIAL_PROJECTS } from '../src/data/projects.js';
import {
  parseGitHubRepoUrl,
  buildGitHubDownloadUrl,
  mapGitHubApiRepoToProject
} from '../src/utils/github.js';
import {
  createServer,
  resolveSafePath,
  resolveSafeLocalProjectPath,
  scanLocalProjectPackages,
  detectInstalledApps
} from '../server.mjs';
import { resolveProjectLogo } from '../src/utils/icons.js';

const __dirname = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('parseGitHubRepoUrl extrai owner e repo corretamente', () => {
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/JorgeMassi/ia-helpers.git'), {
    owner: 'JorgeMassi',
    repo: 'ia-helpers'
  });
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/arifszn/gitprofile/'), {
    owner: 'arifszn',
    repo: 'gitprofile'
  });
  assert.equal(parseGitHubRepoUrl('https://example.com/foo/bar'), null);
});

test('buildGitHubDownloadUrl gera link .zip válido para branch', () => {
  const url = buildGitHubDownloadUrl('https://github.com/JorgeMassi/NAUVOO', 'main');
  assert.equal(url, 'https://github.com/JorgeMassi/NAUVOO/archive/refs/heads/main.zip');
});

test('mapGitHubApiRepoToProject mapeia repositório da API GitHub', () => {
  const mapped = mapGitHubApiRepoToProject({
    id: 123,
    name: 'demo-repo',
    full_name: 'JorgeMassi/demo-repo',
    description: 'Projeto de teste',
    html_url: 'https://github.com/JorgeMassi/demo-repo',
    clone_url: 'https://github.com/JorgeMassi/demo-repo.git',
    default_branch: 'master',
    language: 'TypeScript',
    stargazers_count: 42,
    archived: false,
    owner: { login: 'JorgeMassi' }
  });

  assert.equal(mapped.name, 'demo-repo');
  assert.equal(mapped.downloadUrl, 'https://github.com/JorgeMassi/demo-repo/archive/refs/heads/master.zip');
  assert.equal(mapped.stars, 42);
  assert.ok(mapped.stack.includes('TypeScript'));
});

test('INITIAL_PROJECTS contém NAUVOO, ia-helpers, library-system com os seus packages', () => {
  const names = INITIAL_PROJECTS.map((p) => p.name);
  assert.ok(names.includes('NAUVOO'));
  assert.ok(names.includes('ia-helpers'));
  assert.ok(names.includes('library-system'));
  const nauvoo = INITIAL_PROJECTS.find((p) => p.name === 'NAUVOO');
  assert.ok(Array.isArray(nauvoo.packages) && nauvoo.packages.length >= 2);
  assert.ok(INITIAL_PROJECTS.some((p) => p.category === 'Referências GitHub' && p.stars >= 700));
});

test('resolveSafePath bloqueia path traversal', () => {
  assert.equal(resolveSafePath(__dirname, '/../secret.txt'), null);
  assert.ok(resolveSafePath(__dirname, '/index.html')?.endsWith('index.html'));
});

test('resolveSafeLocalProjectPath permite apenas pastas dentro de scratch', () => {
  assert.equal(resolveSafeLocalProjectPath('C:/Windows/System32'), null);
  assert.ok(resolveSafeLocalProjectPath(__dirname));
});

test('resolveProjectLogo devolve logótipo SVG distinto para projetos conhecidos', () => {
  assert.ok(resolveProjectLogo('NAUVOO').svg?.includes('<svg'));
  assert.ok(resolveProjectLogo('roci-pack-whatsapp').svg?.includes('<svg'));
  assert.ok(resolveProjectLogo('ironvault').svg?.includes('<svg'));
});

test('scanLocalProjectPackages deteta dependências reais de package.json', () => {
  const detected = scanLocalProjectPackages(__dirname);
  const names = detected.map((d) => d.name);
  assert.ok(names.includes('electron'));
  assert.ok(names.includes('electron-builder'));
});

test('detectInstalledApps marca instalado por nome exato ou prefixo e ignora nomes curtos', () => {
  const projects = [
    { id: 'a', name: 'NAUVOO', localPath: 'C:/x/nauvoo' },
    { id: 'b', name: 'glance', localPath: '' },
    { id: 'c', name: 'dashy', localPath: '' }
  ];
  const programs = [
    { name: 'NAUVOO 1.1.0', location: '' },
    { name: 'Glancex', location: '' },
    { name: 'dash', location: '' }
  ];
  const result = detectInstalledApps(projects, programs, () => true);
  assert.equal(result[0].installed, true);
  assert.equal(result[0].hasLocalFolder, true);
  assert.equal(result[1].installed, true);
  assert.equal(result[2].installed, false);
});

test('detectInstalledApps indica pasta local ausente sem marcar como instalado', () => {
  const result = detectInstalledApps(
    [{ id: 'a', name: 'ia-helpers', localPath: 'C:/nao/existe' }],
    [],
    () => false
  );
  assert.equal(result[0].installed, false);
  assert.equal(result[0].hasLocalFolder, false);
});

test('servidor HTTP serve index.html e /api/projects com código 200', async () => {
  const server = createServer(__dirname);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const statusCode = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/`, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject);
  });

  const projectsData = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/api/projects`, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(body) }));
    }).on('error', reject);
  });

  const verData = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/api/version`, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(body) }));
    }).on('error', reject);
  });

  const prefData = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/api/preferences`, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(body) }));
    }).on('error', reject);
  });

  const invalidPost = await fetch(`http://127.0.0.1:${port}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([{ bad: true }])
  });

  const openMissing = await fetch(`http://127.0.0.1:${port}/api/open-local`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'nao-existe', mode: 'explorer' })
  });

  server.close();
  assert.equal(statusCode, 200);
  assert.equal(projectsData.status, 200);
  const nauvooProj = projectsData.json.find((p) => p.id === 'nauvoo-hub');
  assert.equal(nauvooProj?.version, verData.json.currentVersion);
  assert.equal(verData.status, 200);
  assert.ok(/^\d+\.\d+\.\d+$/.test(verData.json.currentVersion));
  assert.equal(prefData.status, 200);
  assert.ok(Array.isArray(prefData.json.accounts));
  assert.equal(invalidPost.status, 400);
  assert.equal(openMissing.status, 404);
});
