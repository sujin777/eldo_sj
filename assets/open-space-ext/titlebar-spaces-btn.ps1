<#
.SYNOPSIS
  ELDO Titlebar ⊞ Spaces Button Overlay (Windows)
  Places a floating 30x30 2x2-grid (⊞) button directly to the LEFT of the ELDO browser's
  Minimize (─) button in the top-right titlebar whenever an ELDO window is active/foreground.
  Clicking it sends `Alt+Shift+O` to open the Ego-Lite-style `N Spaces` Grid View!
#>
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;

public static class EldoWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
}
"@

$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = 'None'
$form.ShowInTaskbar = $false
$form.TopMost = $true
$form.StartPosition = 'Manual'
$form.Size = New-Object System.Drawing.Size(30, 30)
$form.BackColor = [System.Drawing.Color]::FromArgb(242, 242, 242)

$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddEllipse(0, 0, 30, 30)
$form.Region = New-Object System.Drawing.Region($path)

$btn = New-Object System.Windows.Forms.Button
$btn.Dock = 'Fill'
$btn.FlatStyle = 'Flat'
$btn.FlatAppearance.BorderSize = 0
$btn.BackColor = [System.Drawing.Color]::FromArgb(242, 242, 242)
$btn.ForeColor = [System.Drawing.Color]::FromArgb(90, 90, 90)
$btn.Font = New-Object System.Drawing.Font('Segoe UI Symbol', 11, [System.Drawing.FontStyle]::Bold)
$btn.Text = [char]0x229E  # ⊞ 2x2 grid glyph
$btn.Cursor = [System.Windows.Forms.Cursors]::Hand
$form.Controls.Add($btn)

$script:lastTargetHwnd = [IntPtr]::Zero

$btn.Add_Click({
  if ($script:lastTargetHwnd -ne [IntPtr]::Zero) {
    [EldoWin32]::SetForegroundWindow($script:lastTargetHwnd) | Out-Null
    [System.Windows.Forms.SendKeys]::SendWait("%+o") # Alt+Shift+O -> open-spaces-grid
  }
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 220
$timer.Add_Tick({
  $fg = [EldoWin32]::GetForegroundWindow()
  if ($fg -eq $form.Handle) { return }
  $pidOut = 0
  [EldoWin32]::GetWindowThreadProcessId($fg, [ref]$pidOut) | Out-Null
  $proc = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
  $isEldo = $false
  if ($proc -and ($proc.ProcessName -eq 'chrome' -or $proc.ProcessName -eq 'chromium')) {
    $cmdLine = (Get-CimInstance Win32_Process -Filter "ProcessId = $pidOut" -ErrorAction SilentlyContinue).CommandLine
    if ($cmdLine -and $cmdLine -match '\.connect-ai\\browser') { $isEldo = $true }
  }
  if ($isEldo) {
    $rect = New-Object EldoWin32+RECT
    if ([EldoWin32]::GetWindowRect($fg, [ref]$rect)) {
      $script:lastTargetHwnd = $fg
      # Position directly to the left of Windows Minimize (─) button (~152px from right edge)
      $x = $rect.Right - 178
      $y = $rect.Top + 6
      $form.Location = New-Object System.Drawing.Point($x, $y)
      if (-not $form.Visible) { $form.Show() }
    }
  } else {
    if ($form.Visible) { $form.Hide() }
  }
})
$timer.Start()

[System.Windows.Forms.Application]::Run()
