<#
.SYNOPSIS
  ELDO Titlebar 2x2 Grid (Spaces) Button Overlay (Windows)
  - Crisp GDI+ Anti-Aliased 2x2 rounded-square grid icon beside ELDO's Minimize (─) button
  - Clicking directly opens `spaces-grid.html` (N Spaces Grid View) inside the active ELDO browser!
#>
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\ELDO_Titlebar_Spaces_Overlay_V2", [ref]$createdNew)
if (-not $createdNew) { exit 0 }

Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class EldoWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@

$browserHome = Join-Path $env:USERPROFILE ".connect-ai\browser"
$profileDir = Join-Path $browserHome "profile"
$openSpaceExtDir = Join-Path $browserHome "open-space-ext"

# Compute exact Chrome Windows UTF-16LE unpacked extension ID for open-space-ext
$sha = [System.Security.Cryptography.SHA256]::Create()
$normPath = $openSpaceExtDir.Substring(0, 1).ToUpperInvariant() + $openSpaceExtDir.Substring(1)
$hashBytes = $sha.ComputeHash([System.Text.Encoding]::Unicode.GetBytes($normPath))
$extIdChars = New-Object char[] 32
for ($i = 0; $i -lt 16; $i++) {
  $b = $hashBytes[$i]
  $extIdChars[$i * 2] = [char](97 + (($b -shr 4) -band 0x0f))
  $extIdChars[$i * 2 + 1] = [char](97 + ($b -band 0x0f))
}
$openSpaceExtId = -join $extIdChars
$spacesGridUrl = "chrome-extension://$openSpaceExtId/spaces-grid.html"

function Find-EldoChromeExe {
  $engRoot = Join-Path $browserHome "engine"
  if (Test-Path $engRoot) {
    $exe = Get-ChildItem -Path $engRoot -Filter "chrome.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($exe) { return $exe.FullName }
  }
  return $null
}

$script:chromeExe = Find-EldoChromeExe
$script:isHovered = $false
$script:lastTargetHwnd = [IntPtr]::Zero
$script:sawBrowser = $false
$script:lastBrowserSeen = Get-Date
$script:tickCount = 0

# Seamless dark pill matching ELDO dark titlebar (no jagged white circle)
$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = 'None'
$form.ShowInTaskbar = $false
$form.TopMost = $true
$form.StartPosition = 'Manual'
$form.Size = New-Object System.Drawing.Size(34, 28)
$form.BackColor = [System.Drawing.Color]::FromArgb(18, 17, 15)
$form.Cursor = [System.Windows.Forms.Cursors]::Hand

$tip = New-Object System.Windows.Forms.ToolTip
$tip.SetToolTip($form, "ELDO · Open Space (스페이스 전체보기 · 새 스페이스)")

$form.Add_Paint({
  param($sender, $e)
  $g = $e.Graphics
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::FromArgb(18, 17, 15))

  # Hover pill background
  if ($script:isHovered) {
    $pillBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(46, 40, 32))
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $r = 6
    $w = $sender.Width - 2; $h = $sender.Height - 2
    $gp.AddArc(1, 1, $r*2, $r*2, 180, 90)
    $gp.AddArc($w - $r*2, 1, $r*2, $r*2, 270, 90)
    $gp.AddArc($w - $r*2, $h - $r*2, $r*2, $r*2, 0, 90)
    $gp.AddArc(1, $h - $r*2, $r*2, $r*2, 90, 90)
    $gp.CloseFigure()
    $g.FillPath($pillBrush, $gp)
    $pillBrush.Dispose()
    $gp.Dispose()
  }

  # Draw crisp 2x2 rounded-square grid icon (matching Ego Lite's 4-square button)
  $tileColor = if ($script:isHovered) {
    [System.Drawing.Color]::FromArgb(244, 206, 134)
  } else {
    [System.Drawing.Color]::FromArgb(198, 192, 182)
  }
  $brush = New-Object System.Drawing.SolidBrush($tileColor)
  $ox = 10; $oy = 7; $s = 6; $gap = 2
  $g.FillRectangle($brush, $ox, $oy, $s, $s)
  $g.FillRectangle($brush, $ox + $s + $gap, $oy, $s, $s)
  $g.FillRectangle($brush, $ox, $oy + $s + $gap, $s, $s)
  $g.FillRectangle($brush, $ox + $s + $gap, $oy + $s + $gap, $s, $s)
  $brush.Dispose()
})

$form.Add_MouseEnter({
  $script:isHovered = $true
  $form.Invalidate()
})
$form.Add_MouseLeave({
  $script:isHovered = $false
  $form.Invalidate()
})

$form.Add_Click({
  if (-not $script:chromeExe) { $script:chromeExe = Find-EldoChromeExe }
  if ($script:chromeExe -and (Test-Path $script:chromeExe)) {
    # Directly open spaces-grid.html in the running ELDO browser profile (100% reliable, no SendKeys!)
    Start-Process -FilePath $script:chromeExe -ArgumentList @(
      "--user-data-dir=`"$profileDir`"",
      "`"$spacesGridUrl`""
    ) | Out-Null
  } elseif ($script:lastTargetHwnd -ne [IntPtr]::Zero) {
    [EldoWin32]::SetForegroundWindow($script:lastTargetHwnd) | Out-Null
    [System.Windows.Forms.SendKeys]::SendWait("%+o")
  }
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 200
$timer.Add_Tick({
  $script:tickCount++
  $fg = [EldoWin32]::GetForegroundWindow()
  if ($fg -eq $form.Handle) { return }

  $pidOut = 0
  [EldoWin32]::GetWindowThreadProcessId($fg, [ref]$pidOut) | Out-Null
  $proc = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
  $isEldo = $false
  if ($proc -and ($proc.ProcessName -eq 'chrome' -or $proc.ProcessName -eq 'chromium')) {
    $cmdLine = (Get-CimInstance Win32_Process -Filter "ProcessId = $pidOut" -ErrorAction SilentlyContinue).CommandLine
    if ($cmdLine -and $cmdLine -match '\.connect-ai\\browser') {
      $isEldo = $true
      $script:sawBrowser = $true
      $script:lastBrowserSeen = Get-Date
    }
  }

  if ($isEldo) {
    $rect = New-Object EldoWin32+RECT
    if ([EldoWin32]::GetWindowRect($fg, [ref]$rect)) {
      $script:lastTargetHwnd = $fg
      # Position neatly in the dark titlebar right to the left of Windows Minimize (─) button
      $x = $rect.Right - 178
      $y = $rect.Top + 6
      if ($form.Left -ne $x -or $form.Top -ne $y) {
        $form.Location = New-Object System.Drawing.Point($x, $y)
      }
      if (-not $form.Visible) { $form.Show() }
    }
  } else {
    if ($form.Visible) { $form.Hide() }
    if (($script:tickCount % 25) -eq 0 -and $script:sawBrowser) {
      $anyEldo = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match '\.connect-ai\\browser' }
      if (-not $anyEldo -and ((Get-Date) - $script:lastBrowserSeen).TotalSeconds -gt 8) {
        $timer.Stop()
        $form.Close()
        [System.Windows.Forms.Application]::Exit()
      }
    }
  }
})
$timer.Start()

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex() | Out-Null
