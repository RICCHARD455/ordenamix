# Instala la versión publicada, la deja abierta y la actualiza igual que lo hace la app.
$ErrorActionPreference = 'Stop'
$new = (Get-Content package.json -Raw | ConvertFrom-Json).version
$setup = (Resolve-Path "dist/OrdenaMix-Instalador-$new.exe").Path
New-Item -ItemType Directory anterior | Out-Null
gh release download --repo $env:GITHUB_REPOSITORY --pattern 'OrdenaMix-Instalador-*.exe' --dir anterior
$old = (Get-ChildItem anterior/*.exe | Select-Object -First 1).FullName
Write-Host "Anterior: $old"
Start-Process $old -ArgumentList '/S' -Wait
$app = Join-Path $env:LOCALAPPDATA 'Programs\ordenamix\OrdenaMix.exe'
if (-not (Test-Path $app)) { Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Depth 1 | Out-String | Write-Host; throw 'No quedó instalada' }
Write-Host "Instalada: $((Get-Item $app).VersionInfo.ProductVersion)"
Start-Process $app; Start-Sleep 12
$before = @(Get-Process OrdenaMix -ErrorAction SilentlyContinue)
if (-not $before.Count) { throw 'La app no abre' }
Write-Host "Abierta, procesos: $($before.Count), ventana: $(@($before | Where-Object MainWindowTitle).MainWindowTitle)"
$src = Get-Content src/main.js -Raw
if ($src -notmatch "UPDATE_ARGS = \[([^\]]+)\]") { throw 'No encontré los argumentos' }
$argv = $Matches[1] -split ',' | ForEach-Object { $_.Trim().Trim("'") }
Write-Host "Actualizando con: $argv"
$t = Get-Date; Start-Process $setup -ArgumentList $argv
Start-Sleep 1; ($before | Where-Object MainWindowHandle -ne 0) | ForEach-Object { $_.CloseMainWindow() | Out-Null }
$ok = $false
for ($i = 0; $i -lt 90; $i++) {
  Start-Sleep 1
  $v = if (Test-Path $app) { (Get-Item $app).VersionInfo.ProductVersion } else { '' }
  $run = @(Get-Process OrdenaMix -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -gt $t })
  if ($v -like "$new*" -and @($run | Where-Object MainWindowTitle).Count) { $ok = $true; break }
}
Write-Host "Versión: $v. Volvió a abrir: $(@($run).Count) procesos. Tardó $([int]((Get-Date) - $t).TotalSeconds) s"
if (-not $ok) { throw 'La actualización no terminó' }
Start-Sleep 5; if (-not @(Get-Process OrdenaMix -ErrorAction SilentlyContinue).Count) { throw 'La app se cerró sola' }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System;using System.Runtime.InteropServices;public class V{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);}'
$h = (Get-Process OrdenaMix | Where-Object MainWindowTitle | Select-Object -First 1).MainWindowHandle
[V]::ShowWindow($h, 3) | Out-Null; [V]::SetForegroundWindow($h) | Out-Null; Start-Sleep 3
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($img).CopyFromScreen(0, 0, 0, 0, $img.Size); $img.Save("$PWD/ventana.png")
# Barra integrada: arriba a la derecha tienen que verse los tres botones, sobre el fondo de la app y sin franja de título.
$lum = { param($x, $y) $c = $img.GetPixel($x, $y); 0.3 * $c.R + 0.59 * $c.G + 0.11 * $c.B }
$dib = foreach ($k in 3, 2, 1) { $x0 = $b.Width - 46 * $k; $n = 0; for ($x = $x0 + 12; $x -lt $x0 + 34; $x++) { for ($y = 14; $y -lt 38; $y++) { if ((& $lum $x $y) -gt 150) { $n++ } } }; $n }
$franja = & $lum ([int]($b.Width / 2)) 3
Write-Host "Pantalla $($b.Width)x$($b.Height). Botones (minimizar, maximizar, cerrar), puntos claros: $($dib -join ', '). Franja de arriba, brillo: $([int]$franja)"
if (@($dib | Where-Object { $_ -lt 6 }).Count) { throw 'Falta algún botón de la ventana' }
if ($franja -gt 90) { throw 'Sigue la barra de título de Windows' }
Get-Process OrdenaMix | Stop-Process -Force
