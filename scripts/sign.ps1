$ErrorActionPreference = 'Stop'

$subject = 'CN=Jorge Massi (NAUVOO Local)'
$cert = Get-ChildItem -Path 'Cert:\CurrentUser\My' -CodeSigningCert |
  Where-Object { $_.Subject -eq $subject } |
  Sort-Object NotAfter -Descending |
  Select-Object -First 1

if (-not $cert) {
  $cert = New-SelfSignedCertificate -Subject $subject -Type CodeSigningCert -CertStoreLocation 'Cert:\CurrentUser\My' -NotAfter (Get-Date).AddYears(5)
  foreach ($storeName in @('Root', 'TrustedPublisher')) {
    $store = New-Object System.Security.Cryptography.X509Certificates.X509Store($storeName, 'CurrentUser')
    $store.Open('ReadWrite')
    $store.Add($cert)
    $store.Close()
  }
}

$root = Split-Path -Parent $PSScriptRoot
$pkgVersion = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$distTargets = @(
  (Join-Path $root 'dist\win-unpacked\NAUVOO.exe'),
  (Join-Path $root "dist\NAUVOO Setup $pkgVersion.exe"),
  (Join-Path $root "dist\NAUVOO $pkgVersion.exe")
)

foreach ($target in $distTargets) {
  if (Test-Path $target) {
    $sig = Set-AuthenticodeSignature -FilePath $target -Certificate $cert
    Write-Output "$target => $($sig.Status)"
    if ($sig.Status -ne 'Valid') {
      throw "Falha na assinatura de $target ($($sig.Status))"
    }
  }
}

$installedExe = Join-Path $env:LOCALAPPDATA 'Programs\nauvoo\NAUVOO.exe'
if (Test-Path $installedExe) {
  try {
    $sig = Set-AuthenticodeSignature -FilePath $installedExe -Certificate $cert -ErrorAction Stop
    Write-Output "$installedExe => $($sig.Status)"
  } catch {
    Write-Output "$installedExe => Ignorado (aplicação aberta em execução)"
  }
}
