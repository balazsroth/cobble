// Az exe csak azt tudja, amit a böngésző nem: fájlokat ír és olvas a felhasználó által megnyitott helyeken.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use percent_encoding::percent_decode_str;
use serde::Serialize;
use std::{fs, path::{Component, Path, PathBuf}, sync::Mutex, time::UNIX_EPOCH};
use tauri::{ipc::{InvokeBody, Request, Response}, AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

/// Csak ezek alatt a mappák alatt, illetve ezeket a fájlokat érheti el a felület.
#[derive(Default)]
struct Allowed(Mutex<Vec<PathBuf>>);
struct Launch(Mutex<Option<PathBuf>>);

type Res<T> = Result<T, String>;
fn say<E: std::fmt::Display>(e: E) -> String { e.to_string() }

impl Allowed {
    fn add(&self, p: &Path) { self.0.lock().unwrap().push(p.to_path_buf()) }
    fn check(&self, p: &str) -> Res<PathBuf> {
        let path = PathBuf::from(p);
        let clean = path.is_absolute() && !path.components().any(|c| matches!(c, Component::ParentDir));
        if clean && self.0.lock().unwrap().iter().any(|a| path.starts_with(a)) { Ok(path) } else { Err("Ehhez a helyhez nincs hozzáférés.".into()) }
    }
}

#[derive(Serialize)]
struct Stat { time: u64, dir: bool }
#[derive(Serialize)]
struct Item { name: String, dir: bool }

#[tauri::command]
async fn stat(path: String, ok: State<'_, Allowed>) -> Res<Option<Stat>> {
    let Ok(m) = fs::metadata(ok.check(&path)?) else { return Ok(None) };
    let time = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
    Ok(Some(Stat { time, dir: m.is_dir() }))
}
#[tauri::command]
async fn list(path: String, ok: State<'_, Allowed>) -> Res<Vec<Item>> {
    let dir = fs::read_dir(ok.check(&path)?).map_err(say)?;
    // A hivatkozásokat kihagyja, hogy ne lehessen kilépni a mappából.
    Ok(dir.flatten().filter_map(|e| { let t = e.file_type().ok()?; (!t.is_symlink()).then(|| Item { name: e.file_name().to_string_lossy().into(), dir: t.is_dir() }) }).collect())
}
#[tauri::command]
async fn read(path: String, ok: State<'_, Allowed>) -> Res<Response> { fs::read(ok.check(&path)?).map(Response::new).map_err(say) }

fn header(r: &Request<'_>, k: &str) -> Res<String> {
    let v = r.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Hiányzó adat.")?;
    percent_decode_str(v).decode_utf8().map(|s| s.into_owned()).map_err(say)
}
fn body<'a>(r: &'a Request<'_>) -> Res<&'a [u8]> { if let InvokeBody::Raw(b) = r.body() { Ok(b) } else { Err("Hibás adat.".into()) } }

/// Előbb egy ideiglenes fájlba ír, így áramszünetkor sem sérül a régi tartalom.
fn put(path: &Path, data: &[u8]) -> Res<()> {
    let mut name = path.file_name().ok_or("Hibás fájlnév.")?.to_os_string();
    name.push(".tmp~");
    let tmp = path.with_file_name(name);
    fs::write(&tmp, data).map_err(say)?;
    fs::rename(&tmp, path).map_err(|e| { let _ = fs::remove_file(&tmp); say(e) })
}
#[tauri::command]
fn write(request: Request<'_>, ok: State<'_, Allowed>) -> Res<()> { put(&ok.check(&header(&request, "path")?)?, body(&request)?) }
#[tauri::command]
async fn make_dir(path: String, ok: State<'_, Allowed>) -> Res<()> { fs::create_dir_all(ok.check(&path)?).map_err(say) }
#[tauri::command]
async fn remove(path: String, ok: State<'_, Allowed>) -> Res<()> { trash::delete(ok.check(&path)?).map_err(say) }

fn memo(app: &AppHandle) -> Res<PathBuf> { Ok(app.path().app_config_dir().map_err(say)?.join("mappa.txt")) }
#[tauri::command]
async fn home(app: AppHandle, ok: State<'_, Allowed>) -> Res<String> {
    let last = memo(&app).ok().and_then(|f| fs::read_to_string(f).ok()).map(PathBuf::from).filter(|p| p.is_dir());
    let dir = match last { Some(d) => d, None => app.path().document_dir().or_else(|_| app.path().home_dir()).map_err(say)?.join("Cobble") };
    fs::create_dir_all(&dir).map_err(say)?;
    ok.add(&dir);
    Ok(dir.to_string_lossy().into())
}
#[tauri::command]
async fn pick_folder(app: AppHandle, ok: State<'_, Allowed>) -> Res<Option<String>> {
    let Some(p) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    let p = p.into_path().map_err(say)?;
    ok.add(&p);
    if let Ok(f) = memo(&app) { let _ = f.parent().map(fs::create_dir_all); let _ = fs::write(f, p.to_string_lossy().as_bytes()); }
    Ok(Some(p.to_string_lossy().into()))
}
#[tauri::command]
async fn pick_file(app: AppHandle, ok: State<'_, Allowed>) -> Res<Option<String>> {
    let Some(p) = app.dialog().file().add_filter("Cobble és Markdown", &["cobble", "lapka", "md", "markdown", "txt"]).blocking_pick_file() else { return Ok(None) };
    let p = p.into_path().map_err(say)?;
    allow_file(&ok, &p);
    Ok(Some(p.to_string_lossy().into()))
}
#[tauri::command]
async fn save_as(app: AppHandle, request: Request<'_>) -> Res<bool> {
    let name = header(&request, "name")?;
    let Some(p) = app.dialog().file().set_file_name(&name).blocking_save_file() else { return Ok(false) };
    put(&p.into_path().map_err(say)?, body(&request)?)?;
    Ok(true)
}
#[tauri::command]
fn launch_file(l: State<'_, Launch>) -> Option<String> { l.0.lock().unwrap().take().map(|p| p.to_string_lossy().into()) }
#[tauri::command]
fn open_url(url: String) -> Res<()> {
    let u = url.to_lowercase();
    if ["https://", "http://", "mailto:", "tel:"].iter().any(|s| u.starts_with(s)) { open::that_detached(url).map_err(say) } else { Err("Ez a link nem nyitható meg.".into()) }
}

fn allow_file(ok: &Allowed, p: &Path) { ok.add(p); }
/// Az indításkor kapott fájl (dupla kattintás a Fájlkezelőben).
fn file_arg(args: &[String], cwd: &Path) -> Option<PathBuf> {
    let p = cwd.join(args.get(1)?);
    let ours = p.extension().and_then(|e| e.to_str()).is_some_and(|e| ["cobble", "lapka"].contains(&e.to_lowercase().as_str()));
    (ours && p.is_file()).then_some(p)
}

/// Az ablak és a tálca pontosan akkora ikont kap, amekkorát kirajzol, különben a Windows a legnagyobbat kicsinyítené le, durván.
#[cfg(windows)]
fn sharp_icons(w: &tauri::Window) {
    use windows_sys::Win32::{System::LibraryLoader::GetModuleHandleW, UI::{HiDpi::GetDpiForWindow, WindowsAndMessaging::{LoadImageW, SendMessageW, ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_SHARED, WM_SETICON}}};
    let Ok(h) = w.hwnd() else { return };
    unsafe {
        let dpi = GetDpiForWindow(h.0 as _).max(96) as i32;
        // A tálca 24, az ablaklista 16 képpontos ikont mutat 100%-os nagyításnál. A 32512 az ikon azonosítója az exében.
        for (which, size) in [(ICON_BIG, 24), (ICON_SMALL, 16)] {
            let px = (size * dpi + 48) / 96;
            let icon = LoadImageW(GetModuleHandleW(std::ptr::null()), 32512 as *const u16, IMAGE_ICON, px, px, LR_SHARED);
            if !icon.is_null() { SendMessageW(h.0 as _, WM_SETICON, which as usize, icon as isize); }
        }
    }
}
#[cfg(not(windows))]
fn sharp_icons(_: &tauri::Window) {}

/// Automatikusan elrejtett tálcánál a teljes méretű ablak szélén kimarad egy képpont, hogy a tálca elő tudjon jönni.
/// Ezt a sort senki sem festi ki, ezért fehér csíknak látszhat. Itt az app hátterének színét kapja.
#[cfg(windows)]
mod edge {
    use std::{mem::{size_of, zeroed}, sync::atomic::{AtomicU32, Ordering::Relaxed}};
    use windows_sys::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
        Graphics::Gdi::{ClientToScreen, GetMonitorInfoW, GetWindowDC, MonitorFromWindow, ReleaseDC, StretchDIBits, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, MONITORINFO, MONITOR_DEFAULTTONEAREST, SRCCOPY},
        UI::{Shell::{DefSubclassProc, SetWindowSubclass}, WindowsAndMessaging::{GetClientRect, GetWindowRect, IsZoomed, WM_ACTIVATE, WM_NCACTIVATE, WM_NCPAINT, WM_WINDOWPOSCHANGED}},
    };
    static COLOR: AtomicU32 = AtomicU32::new(0xffff_ffff);

    pub unsafe fn paint(h: HWND) {
        if IsZoomed(h) == 0 { return }
        let (mut w, mut c, mut p): (RECT, RECT, POINT) = zeroed();
        let mut m = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..zeroed() };
        if GetWindowRect(h, &mut w) == 0 || GetClientRect(h, &mut c) == 0 || ClientToScreen(h, &mut p) == 0 || GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), &mut m) == 0 { return }
        let (s, r, b) = (m.rcMonitor, p.x + c.right, p.y + c.bottom);
        let dc = GetWindowDC(h);
        if dc.is_null() { return }
        // Egyetlen, teljesen fedő képpontot nyújt szét, mert a sima GDI-kitöltés átlátszónak hagyná a sort.
        let px = COLOR.load(Relaxed);
        let info = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: 1, biHeight: 1, biPlanes: 1, biBitCount: 32, ..zeroed() }, ..zeroed() };
        for (x0, y0, x1, y1) in [(s.left, b, s.right, s.bottom), (s.left, s.top, s.right, p.y), (s.left, s.top, p.x, s.bottom), (r, s.top, s.right, s.bottom)] {
            // Csak a vékony hézagot, a látható tálca helyét nem.
            let (dx, dy) = (x1 - x0, y1 - y0);
            if dx > 0 && dy > 0 && dx.min(dy) <= 4 { StretchDIBits(dc, x0 - w.left, y0 - w.top, dx, dy, 0, 0, 1, 1, &px as *const u32 as _, &info, DIB_RGB_COLORS, SRCCOPY); }
        }
        ReleaseDC(h, dc);
    }
    unsafe extern "system" fn hook(h: HWND, msg: u32, w: WPARAM, l: LPARAM, _: usize, _: usize) -> LRESULT {
        let r = DefSubclassProc(h, msg, w, l);
        if matches!(msg, WM_NCPAINT | WM_NCACTIVATE | WM_ACTIVATE | WM_WINDOWPOSCHANGED) { paint(h) }
        r
    }
    pub fn color(h: HWND, rgb: (u8, u8, u8)) {
        COLOR.store(0xff00_0000 | (rgb.0 as u32) << 16 | (rgb.1 as u32) << 8 | rgb.2 as u32, Relaxed);
        unsafe { SetWindowSubclass(h, Some(hook), 1, 0); paint(h) }
    }
}

/// Az ablak alapszíne az app témáját követi (style.css: --bg), így sehol sem villan ki fehér.
fn backdrop(w: &tauri::WebviewWindow) {
    let c = if matches!(w.theme(), Ok(tauri::Theme::Dark)) { (0x19, 0x19, 0x19) } else { (0xff, 0xff, 0xff) };
    let _ = w.set_background_color(Some(tauri::window::Color(c.0, c.1, c.2, 255)));
    #[cfg(windows)]
    if let Ok(h) = w.hwnd() { edge::color(h.0 as _, c) }
}

fn main() {
    let cwd = std::env::current_dir().unwrap_or_default();
    let first = file_arg(&std::env::args_os().map(|a| a.to_string_lossy().into_owned()).collect::<Vec<_>>(), &cwd);
    let allowed = Allowed::default();
    if let Some(p) = &first { allow_file(&allowed, p) }
    tauri::Builder::default()
        // Második indításkor a már nyitott ablak kapja meg a fájlt.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(p) = file_arg(&args, Path::new(&cwd)) {
                allow_file(&app.state::<Allowed>(), &p);
                let _ = app.emit("open-file", p.to_string_lossy());
            }
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(allowed)
        .manage(Launch(Mutex::new(first)))
        .invoke_handler(tauri::generate_handler![stat, list, read, write, make_dir, remove, home, pick_folder, pick_file, save_as, launch_file, open_url])
        .setup(|app| { if let Some(w) = app.get_webview_window("main") { sharp_icons(&w.as_ref().window()); backdrop(&w) } Ok(()) })
        .on_window_event(|w, e| match e {
            tauri::WindowEvent::ScaleFactorChanged { .. } => sharp_icons(w),
            tauri::WindowEvent::ThemeChanged(_) => if let Some(v) = w.get_webview_window(w.label()) { backdrop(&v) },
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("A Cobble nem tudott elindulni");
}
