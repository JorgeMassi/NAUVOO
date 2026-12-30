$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Output '=== [1/4] Testes unitários (npm test) ==='
npm test
if ($LASTEXITCODE -ne 0) { throw 'Falha nos testes unitários.' }

Write-Output '=== [2/4] Verificação de sintaxe JS/MJS ==='
$jsFiles = @('server.mjs', 'src/app.js', 'src/data/projects.js', 'src/utils/github.js', 'tests/nauvoo.test.mjs')
foreach ($f in $jsFiles) {
  node --check $f
  if ($LASTEXITCODE -ne 0) { throw "Erro de sintaxe em $f" }
}

Write-Output '=== [3/4] Build desktop + assinatura local ==='
npm run build:signed
if ($LASTEXITCODE -ne 0) { throw 'Falha no build ou assinatura.' }

Write-Output '=== [4/4] Verificação dos artefactos em dist/ ==='
$pkgVersion = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$expected = @(
  (Join-Path $root "dist\NAUVOO Setup $pkgVersion.exe"),
  (Join-Path $root "dist\NAUVOO $pkgVersion.exe"),
  (Join-Path $root 'dist\win-unpacked\NAUVOO.exe')
)
foreach ($item in $expected) {
  if (-not (Test-Path $item)) { throw "Artefacto em falta: $item" }
  $sig = Get-AuthenticodeSignature -FilePath $item
  Write-Output "$item => $($sig.Status)"
  if ($sig.Status -ne 'Valid') { throw "Assinatura inválida em $item" }
}

Write-Output '=== CI LOCAL CONCLUÍDA COM SUCESSO ==='
