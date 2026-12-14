# Compile l'APK du projecteur et le copie dans dist\Projection.apk.
#
# Sous Windows, l'outil de compilation C++ fourni avec le SDK Android (ninja 1.10) ne gère pas
# les chemins de plus de 260 caractères, et ceux de ce projet les dépassent. Le script compile
# donc une copie du projet placée dans un dossier au chemin court (par défaut %USERPROFILE%\pgb,
# modifiable avec la variable PROJECTION_BUILD_DIR), puis rapporte l'APK ici.
# Une lettre de lecteur temporaire (subst) ne suffit pas : Node la résout vers le chemin long.

$project = Split-Path -Parent $PSScriptRoot
$build = if ($env:PROJECTION_BUILD_DIR) { $env:PROJECTION_BUILD_DIR } else { Join-Path $env:USERPROFILE 'pgb' }

if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
if (-not (Test-Path $env:ANDROID_HOME)) { throw "SDK Android introuvable : $env:ANDROID_HOME" }

function Copy-Mirror([string]$from, [string]$to) {
    robocopy $from $to /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copie impossible de $from vers $to (robocopy, code $LASTEXITCODE)." }
}

Write-Host "Copie du projet vers $build ..."
New-Item -ItemType Directory -Force $build | Out-Null
# Les sources et les modules. Le dossier android\ n'est pas copié : il est régénéré dans la copie.
foreach ($dir in 'assets', 'src', 'plugins', 'node_modules') {
    Copy-Mirror (Join-Path $project $dir) (Join-Path $build $dir)
}
Get-ChildItem $project -File | Copy-Item -Destination $build -Force

$env:CI = '1'
Push-Location $build
try {
    Write-Host 'Génération du projet Android ...'
    npx expo prebuild --platform android
    if ($LASTEXITCODE -ne 0) { throw "La génération du projet Android a échoué (code $LASTEXITCODE)." }

    Write-Host 'Compilation ...'
    Push-Location android
    try {
        .\gradlew.bat assembleRelease --console=plain
        if ($LASTEXITCODE -ne 0) { throw "La compilation a échoué (code $LASTEXITCODE)." }
    } finally { Pop-Location }
} finally { Pop-Location }

$apk = Join-Path $build 'android\app\build\outputs\apk\release\app-release.apk'
$dist = Join-Path $project 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
Copy-Item $apk (Join-Path $dist 'Projection.apk') -Force
Write-Host ''
Write-Host "APK prêt : $(Join-Path $dist 'Projection.apk')"
