<#
.SYNOPSIS
  ELDO Titlebar ⊞ Spaces Button Overlay (Windows)
  Places a floating 28x28 2x2-grid (⊞) button directly to the LEFT of the ELDO browser's
  Minimize (─) button in the top-right titlebar whenever an ELDO window is active/foreground.
  Clicking it sends `Alt+Shift+O` to open the Ego-Lite-style `N Spaces` Grid View!
  Uses a single-instance mutex and exits cleanly once ELDO browser closes.
#>
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\ELDO_Titlebar_Spaces_Overlay", [ref]$createdNew)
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

$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = 'None'
$form.ShowInTaskbar = $false
$form.TopMost = $true
$form.StartPosition = 'Manual'
$form.Size = New-Object System.Drawing.Size(28, 28)
$form.BackColor = [System.Drawing.Color]::FromArgb(40, 38, 36)

$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddEllipse(0, 0, 28, 28)
$form.Region = New-Object System.Drawing.Region($path)

$btn = New-Object System.Windows.Forms.Button
$btn.Dock = 'Fill'
$btn.FlatStyle = 'Flat'
$btn.FlatAppearance.BorderSize = 0
$btn.BackColor = [System.Drawing.Color]::FromArgb(45, 42, 38)
$btn.ForeColor = [System.Drawing.Color]::FromArgb(244, 206, 134)
$btn.Font = New-Object System.Drawing.Font('Segoe UI Symbol', 10, [System.Drawing.FontStyle]::Bold)
$btn.Text = [char]0x229E  # ⊞ 2x2 grid glyph
$btn.Cursor = [System.Windows.Forms.Cursors]::Hand
$tip = New-Object System.Windows.Forms.ToolTip
$tip.SetToolTip($btn, "ELDO · Spaces 전체보기 (Alt+Shift+O)")
$form.Controls.Add($btn)

$script:lastTargetHwnd = [IntPtr]::Zero
$script:startedAt = Get-Date
$script:sawBrowser = $false
$script:lastBrowserSeen = Get-Date

$btn.Add_Click({
  if ($script:lastTargetHwnd -ne [IntPtr]::Zero) {
    [EldoWin32]::SetForegroundWindow($script:lastTargetHwnd) | Out-Null
    [System.Windows.Forms.SendKeys]::SendWait("%+o") # Alt+Shift+O -> open-spaces-grid
  }
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 220
$script:tickCount = 0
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
      # Position directly to the left of Windows Minimize (─) button (~178px from right edge)
      $x = $rect.Right - 178
      $y = $rect.Top + 7
      $form.Location = New-Object System.Drawing.Point($x, $y)
      if (-not $form.Visible) { $form.Show() }
    }
  } else {
    if ($form.Visible) { $form.Hide() }
    # Every ~5s check if ELDO browser is completely closed; if so, exit cleanly
    if (($script:tickCount % 22) -eq 0 -and $script:sawBrowser) {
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
