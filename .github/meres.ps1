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
 [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
 [StructLayout(LayoutKind.Sequential)] public struct AB { public int cb; public IntPtr h; public uint m, e; public R rc; public IntPtr l; }
 [DllImport("shell32.dll")] public static extern IntPtr SHAppBarMessage(uint m, ref AB d);
 [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string n);
 [DllImport("user32.dll")] public static extern IntPtr GetWindowDC(IntPtr h);
 [DllImport("user32.dll")] public static extern int FillRect(IntPtr dc, ref R r, IntPtr b);
 [DllImport("gdi32.dll")] public static extern IntPtr CreateSolidBrush(int c);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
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
$d = New-Object W+AB; $d.cb = [Runtime.InteropServices.Marshal]::SizeOf($d); $d.h = [W]::FindWindow('Shell_TrayWnd', $null); $d.l = [IntPtr]1
[void][W]::SHAppBarMessage(10, [ref]$d); [void][W]::SetCursorPos(500, 300); Start-Sleep 2
$q = New-Object W+AB; $q.cb = $d.cb; "autohide allapot: $([W]::SHAppBarMessage(4, [ref]$q))  munka $([Windows.Forms.Screen]::PrimaryScreen.WorkingArea)"
[void][W]::ShowWindow($h, 9); [void][W]::MoveWindow($h, 60, 40, 850, 620, $true); [void][W]::SetForegroundWindow($h); Start-Sleep 1
[void][W]::ShowWindow($h, 3); [void][W]::SetForegroundWindow($h); Start-Sleep 3; Mer 'autohide, alap'
function Talca($n) { $r = New-Object R; [void][W]::GetWindowRect($d.h, [ref]$r); "== talca $n : $($r.T)-$($r.B)" }
Talca 'rejtve'
foreach ($y in 740, 755, 764, 766, 767, 767, 767) { [void][W]::SetCursorPos(500, $y); [W]::mouse_event(1, 1, 1, 0, 0); Start-Sleep -Milliseconds 300 }; Start-Sleep 1; Talca 'egerrel az aljan'
[void][W]::SetCursorPos(500, 300); [W]::mouse_event(1, 1, 1, 0, 0); Start-Sleep 3; [void][W]::SetForegroundWindow($h); Start-Sleep 1; Talca 'eger el'; Mer 'talca utan'
[void][W]::ShowWindow($h, 6); Start-Sleep 1; [void][W]::ShowWindow($h, 3); Start-Sleep 2; Mer 'kicsinyites utan'
$n = Start-Process notepad -PassThru; Start-Sleep 3; Mer 'mas ablak aktiv'
[void][W]::ShowWindow($h, 9); Start-Sleep 1; Mer 'ablakban'
"fut: $(!(Get-Process Cobble).HasExited)"
Stop-Process -Name Cobble, notepad -EA 0
