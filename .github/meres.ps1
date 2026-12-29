param($exe = (Get-ChildItem $env:LOCALAPPDATA -Recurse -Filter Cobble.exe -EA 0 | Select-Object -First 1).FullName)
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public struct R { public int L,T,Ri,B; }
public static class W {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out R r);
 [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref System.Drawing.Point p);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x,int y,int w,int hh,bool r);
}
'@ -ReferencedAssemblies System.Drawing, System.Drawing.Primitives
[void][W]::SetProcessDPIAware()
"build $([Environment]::OSVersion.Version.Build), kepernyo $([Windows.Forms.Screen]::PrimaryScreen.Bounds), munka $([Windows.Forms.Screen]::PrimaryScreen.WorkingArea), exe $exe"
Start-Process $exe; Start-Sleep 9
$h = (Get-Process Cobble).MainWindowHandle
function Mer($nev) {
  $r = New-Object R; $c = New-Object R; $p = New-Object Drawing.Point 0, 0
  [void][W]::GetWindowRect($h, [ref]$r); [void][W]::GetClientRect($h, [ref]$c); [void][W]::ClientToScreen($h, [ref]$p)
  "== $nev  ablak $($r.L),$($r.T)-$($r.Ri),$($r.B)  kliens $($p.X),$($p.Y)-$($p.X+$c.Ri),$($p.Y+$c.B)"
  $s = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object Drawing.Bitmap $s.Width, $s.Height
  [Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size)
  $al = $p.Y + $c.B; $x = $p.X + [int]($c.Ri * .6); $o = foreach ($y in ($al - 4)..($al + 5)) { if ($y -lt $s.Height -and $y -ge 0) { "$($y-$al):" + $b.GetPixel($x, $y).Name.Substring(2) } }; "alul   $o"
  $o = foreach ($y in ($p.Y - 4)..($p.Y + 2)) { if ($y -ge 0) { "$($y-$p.Y):" + $b.GetPixel($x, $y).Name.Substring(2) } }; "felul  $o"
  $j = $p.X + $c.Ri; $ym = $p.Y + [int]($c.B / 2); $o = foreach ($q in ($j - 3)..($j + 4)) { if ($q -lt $s.Width) { "$($q-$j):" + $b.GetPixel($q, $ym).Name.Substring(2) } }; "jobb   $o"
}
[void][W]::ShowWindow($h, 9); [void][W]::MoveWindow($h, 60, 40, 850, 620, $true); [void][W]::SetForegroundWindow($h); Start-Sleep 2; Mer 'kicsi, aktiv'
$n = Start-Process notepad -PassThru; Start-Sleep 2; $n.CloseMainWindow() | Out-Null; Start-Sleep 1; Mer 'kicsi, hatterben'
[void][W]::ShowWindow($h, 3); [void][W]::SetForegroundWindow($h); Start-Sleep 2; Mer 'teljes'
Stop-Process -Name Cobble
