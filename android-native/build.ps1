param(
    [string] $JavaHome = "",
    [string] $Platform = "",
    [string] $BuildTools = ""
)

$ErrorActionPreference = 'Stop'

$defaultKit = Join-Path $env:LOCALAPPDATA 'Temp\fakulteti-android-buildkit'
if (-not $JavaHome)   { $JavaHome   = Join-Path $defaultKit 'jdk-21.0.13.0.2+1' }
if (-not $Platform)   { $Platform   = Join-Path $defaultKit 'android-35' }
if (-not $BuildTools) { $BuildTools = Join-Path $defaultKit 'android-15' }

$env:JAVA_HOME = (Resolve-Path -LiteralPath $JavaHome).Path
$env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
$androidJar = (Resolve-Path -LiteralPath (Join-Path $Platform 'android.jar')).Path
$BuildTools = (Resolve-Path -LiteralPath $BuildTools).Path

$outputDir = Join-Path $PSScriptRoot 'build'
$workDir = Join-Path $outputDir ([Guid]::NewGuid().ToString('N'))
$classDir = Join-Path $workDir 'classes'
$dexDir = Join-Path $workDir 'dex'
$resourceDir = Join-Path $workDir 'res'
$iconDir = Join-Path $resourceDir 'mipmap-xxxhdpi'
$signingDir = Join-Path $PSScriptRoot '.signing'

New-Item -ItemType Directory -Path $classDir, $dexDir, $iconDir, $signingDir -Force | Out-Null
Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'res') -Directory | Copy-Item -Destination $resourceDir -Recurse
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\icon-512.png') -Destination (Join-Path $iconDir 'ic_launcher.png')

$compiledResources = Join-Path $workDir 'resources.zip'
$unsignedApk = Join-Path $workDir 'unsigned.apk'
$alignedApk = Join-Path $workDir 'aligned.apk'
$classJar = Join-Path $workDir 'classes.jar'
$finalApk = Join-Path $outputDir 'Emma-Space.apk'
$keyStore = Join-Path $signingDir 'emma-preview.keystore'

& (Join-Path $BuildTools 'aapt2.exe') compile --dir $resourceDir -o $compiledResources
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

& (Join-Path $BuildTools 'aapt2.exe') link -I $androidJar --manifest (Join-Path $PSScriptRoot 'AndroidManifest.xml') --java $workDir -o $unsignedApk $compiledResources
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

$sources = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'src') -Recurse -File -Filter '*.java' | Select-Object -ExpandProperty FullName)
$resourceIds = Join-Path $workDir 'io\github\grenthoxha\emmaspace\R.java'
& (Join-Path $env:JAVA_HOME 'bin\javac.exe') --release 17 -encoding UTF-8 -classpath $androidJar -d $classDir @sources $resourceIds
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

& (Join-Path $env:JAVA_HOME 'bin\jar.exe') cf $classJar -C $classDir .
if ($LASTEXITCODE -ne 0) { throw "jar failed" }

& (Join-Path $env:JAVA_HOME 'bin\java.exe') -cp (Join-Path $BuildTools 'lib\d8.jar') com.android.tools.r8.D8 --min-api 24 --lib $androidJar --output $dexDir $classJar
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

# Add classes.dex into the APK zip
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($unsignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $dexDir 'classes.dex'), 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally {
    $zip.Dispose()
}

& (Join-Path $BuildTools 'zipalign.exe') -f -p 4 $unsignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

if (-not (Test-Path -LiteralPath $keyStore)) {
    & (Join-Path $env:JAVA_HOME 'bin\java.exe') --add-exports java.base/sun.security.tools.keytool=ALL-UNNAMED sun.security.tools.keytool.Main -genkeypair -noprompt -keystore $keyStore -storetype JKS -storepass emmaspace2026 -keypass emmaspace2026 -alias emmaspace -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Emma Space, OU=App, O=Emma Space, L=Prishtina, C=XK"
    if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

& (Join-Path $env:JAVA_HOME 'bin\java.exe') -jar (Join-Path $BuildTools 'lib\apksigner.jar') sign --ks $keyStore --ks-type JKS --ks-pass pass:emmaspace2026 --key-pass pass:emmaspace2026 --ks-key-alias emmaspace --out $finalApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

& (Join-Path $env:JAVA_HOME 'bin\java.exe') -jar (Join-Path $BuildTools 'lib\apksigner.jar') verify --verbose $finalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

& (Join-Path $BuildTools 'zipalign.exe') -c 4 $finalApk
if ($LASTEXITCODE -ne 0) { throw "zipalign check failed" }

Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue
Get-Item -LiteralPath $finalApk | Select-Object FullName, Length, LastWriteTime
