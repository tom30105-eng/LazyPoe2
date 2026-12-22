//! Local plain-text note windows. One worker owns creation/removal; no game input synthesis.
use crate::settings;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetWindowLongPtrW, SW_SHOWNOACTIVATE, SetWindowLongPtrW, ShowWindow, WS_EX_NOACTIVATE,
};

/// Where a note window is being dragged or resized (or was just dropped), by window label. While an
/// entry is there, the periodic refresh keeps the window at that place (and size, for a resize)
/// instead of the saved one, so it is never snapped back; the entry goes once the saved values have
/// caught up.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Moving {
    x: i32,
    y: i32,
    /// Physical width and height, for a resize; a move keeps the saved size.
    size: Option<(i32, i32)>,
    active: bool,
}
static MOVING: Mutex<Option<HashMap<String, Moving>>> = Mutex::new(None);
fn moving(label: &str) -> Option<Moving> {
    MOVING.lock().ok()?.as_ref()?.get(label).copied()
}
fn set_moving(label: &str, value: Option<Moving>) {
    if let Ok(mut guard) = MOVING.lock() {
        let map = guard.get_or_insert_with(HashMap::new);
        match value {
            Some(m) => map.insert(label.to_string(), m),
            None => map.remove(label),
        };
    }
}
/// The place and size a note window should have: a drag or resize in progress (or one not yet
/// saved) wins over the saved values; a finished one is forgotten once the saved values match it.
fn target_rect(m: Option<Moving>, saved: (i32, i32), saved_size: (i32, i32)) -> ((i32, i32), (i32, i32), bool) {
    match m {
        Some(m) if m.active || (m.x, m.y) != saved || m.size.is_some_and(|z| z != saved_size) => {
            ((m.x, m.y), m.size.unwrap_or(saved_size), false)
        }
        Some(_) => (saved, saved_size, true),
        None => (saved, saved_size, false),
    }
}
/// Smallest and largest note window, in physical pixels (also the Notepad fields' limits).
const MIN_SIZE: (f64, f64) = (160., 80.);
const MAX_SIZE: (f64, f64) = (1600., 1200.);
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Appearance {
    pub pinned: bool,
    pub font: String,
    pub size: f64,
    pub color: String,
    pub background: f64,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
impl Default for Appearance {
    fn default() -> Self {
        Self {
            pinned: false,
            font: "sans-serif".into(),
            size: 20.,
            color: "#e8e2d0".into(),
            background: 0.8,
            x: 80.,
            y: 80.,
            width: 320.,
            height: 180.,
        }
    }
}
impl Appearance {
    fn normalize(&mut self) {
        let d = Self::default();
        if !["sans-serif", "serif", "monospace"].contains(&self.font.as_str()) {
            self.font = d.font;
        }
        if self.color.len() != 7
            || !self.color.starts_with('#')
            || !self.color.as_bytes()[1..].iter().all(|b| b.is_ascii_hexdigit())
        {
            self.color = d.color;
        }
        self.size = finite(self.size, 20., 12., 72.);
        self.background = finite(self.background, 0.8, 0., 1.);
        self.width = finite(self.width, 320., MIN_SIZE.0, MAX_SIZE.0);
        self.height = finite(self.height, 180., MIN_SIZE.1, MAX_SIZE.1);
        self.x = finite(self.x, 80., -100000., 100000.);
        self.y = finite(self.y, 80., -100000., 100000.);
    }
}
fn finite(v: f64, d: f64, min: f64, max: f64) -> f64 {
    if v.is_finite() { v.clamp(min, max) } else { d }
}
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct NoteLine {
    pub text: String,
    pub checked: bool,
    pub priority: String,
}
/// Longest note title kept, in characters.
pub const TITLE_MAX: usize = 80;
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NoteDetails {
    pub mode: String,
    pub lines: Vec<NoteLine>,
    pub appearance: Appearance,
    /// User text naming the note; always shown in Notepad, on the screen note only with `show_title`.
    pub title: String,
    pub show_title: bool,
}
impl Default for NoteDetails {
    fn default() -> Self {
        Self { mode: "text".into(), lines: vec![], appearance: Appearance::default(), title: String::new(), show_title: false }
    }
}
impl NoteDetails {
    fn normalize(&mut self) {
        self.appearance.normalize();
        self.title = self.title.chars().filter(|c| !c.is_control()).take(TITLE_MAX).collect();
    }
}
/// Note windows are labelled `note-<index in the notepad>`; they live as long as that entry is
/// shown on screen, and follow content or style changes without being rebuilt.
fn identity(label: &str) -> Result<usize, String> {
    let rest = label.strip_prefix("note-").ok_or("not a note window")?;
    if rest.is_empty() || !rest.bytes().all(|b| b.is_ascii_digit()) {
        return Err("invalid note".into());
    }
    rest.parse().map_err(|_| "invalid note".into())
}
fn index(window: &WebviewWindow) -> Result<usize, String> {
    identity(window.label())
}
fn menu_editable(visible: bool, minimized: bool, foreground: bool) -> bool {
    visible && !minimized && foreground
}
/// Whether the window in front is one of the app's note windows: clicking a note may give it the
/// focus, which must not count as the main menu losing it.
pub fn note_in_front(app: &AppHandle) -> bool {
    let front = crate::win::foreground();
    app.webview_windows()
        .iter()
        .any(|(label, w)| label.starts_with("note-") && w.hwnd().is_ok_and(|h| h.0 as isize == front))
}
pub fn unlocked(app: &AppHandle) -> bool {
    app.get_webview_window("main").is_some_and(|w| {
        menu_editable(
            w.is_visible().unwrap_or(false),
            w.is_minimized().unwrap_or(true),
            w.hwnd().is_ok_and(|h| h.0 as isize == crate::win::foreground()) || note_in_front(app),
        )
    })
}
#[tauri::command]
pub fn read_note(app: AppHandle, window: WebviewWindow) -> Result<serde_json::Value, String> {
    let s = settings::current(&app);
    let i = index(&window)?;
    let text = s.notepad.get(i).ok_or("removed")?;
    let mut d = s.note_details.get(i).cloned().unwrap_or_default();
    d.normalize();
    if !d.appearance.pinned {
        return Err("hidden".into());
    }
    fit(&window, &d.appearance)?;
    if let Ok(p) = window.outer_position() {
        d.appearance.x = p.x as f64;
        d.appearance.y = p.y as f64;
    }
    lock(&window, unlocked(&app))?;
    if !window.is_visible().unwrap_or(false) {
        let h = window.hwnd().map_err(|_| "no native note handle")?;
        unsafe {
            if GetWindowLongPtrW(HWND(h.0), GWL_EXSTYLE) & WS_EX_NOACTIVATE.0 as isize == 0 {
                return Err("note activation guard missing".into());
            }
            let _ = ShowWindow(HWND(h.0), SW_SHOWNOACTIVATE);
        }
    }
    Ok(serde_json::json!({"text":text,"details":d,"unlocked":unlocked(&app)}))
}
#[tauri::command]
/// Moves a note window while it is dragged (`done` false: the window only, nothing saved), then
/// saves where it was dropped (`done` true). The window itself is never rebuilt.
pub fn move_note(app: AppHandle, window: WebviewWindow, x: f64, y: f64, done: bool) -> Result<(), String> {
    let i = index(&window)?;
    let label = window.label().to_string();
    if !unlocked(&app) || !x.is_finite() || !y.is_finite() {
        // Locked mid-drag (the main window lost focus): back to the saved place.
        set_moving(&label, None);
        return Err("locked".into());
    }
    let (px, py) = (x.round() as i32, y.round() as i32);
    if done && !needs_save(window.outer_position().ok().map(|p| (p.x, p.y)), moving(&label), (px, py)) {
        // Dropped where it already is (a click without movement): nothing to save or redo.
        set_moving(&label, None);
        return Ok(());
    }
    if !done {
        set_moving(&label, Some(Moving { x: px, y: py, size: None, active: true }));
        return window.set_position(PhysicalPosition::new(px, py)).map_err(|e| e.to_string());
    }
    set_moving(&label, Some(Moving { x: px, y: py, size: None, active: false }));
    let (x, y) = (px as f64, py as f64);
    let saved = settings::update(&app, |s| {
        index(&window)?;
        if !unlocked(&app) {
            return Err("locked".into());
        }
        if i >= s.notepad.len() {
            return Err("removed".into());
        }
        let d = s.note_details.get_mut(i).ok_or("removed")?;
        if !d.appearance.pinned {
            return Err("hidden".into());
        }
        d.appearance.x = x;
        d.appearance.y = y;
        d.appearance.normalize();
        Ok(())
    });
    if saved.is_err() {
        set_moving(&label, None);
    }
    saved.map(|_| ())
}
/// Resizes a note window from one of its edges or corners while unlocked: the window only while the
/// pointer moves (`done` false, nothing saved), then its place and size are saved once (`done` true).
/// A resize from the left or top edge moves the window too. The window itself is never rebuilt.
#[tauri::command]
pub fn resize_note(
    app: AppHandle,
    window: WebviewWindow,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    done: bool,
) -> Result<(), String> {
    let i = index(&window)?;
    let label = window.label().to_string();
    if !unlocked(&app) || ![x, y, width, height].iter().all(|v| v.is_finite()) {
        set_moving(&label, None);
        return Err("locked".into());
    }
    let (px, py) = (x.round() as i32, y.round() as i32);
    let (w, h) = resize_bounds(width, height);
    if done {
        let current = window
            .outer_position()
            .ok()
            .zip(window.inner_size().ok())
            .map(|(p, z)| ((p.x, p.y), (z.width as i32, z.height as i32)));
        if !moving(&label).is_some_and(|m| m.active) && current == Some(((px, py), (w, h))) {
            // Released without resizing: nothing to save.
            set_moving(&label, None);
            return Ok(());
        }
    } else {
        set_moving(&label, Some(Moving { x: px, y: py, size: Some((w, h)), active: true }));
        window.set_position(PhysicalPosition::new(px, py)).map_err(|e| e.to_string())?;
        return window.set_size(PhysicalSize::new(w as u32, h as u32)).map_err(|e| e.to_string());
    }
    set_moving(&label, Some(Moving { x: px, y: py, size: Some((w, h)), active: false }));
    let saved = settings::update(&app, |s| {
        if !unlocked(&app) {
            return Err("locked".into());
        }
        if i >= s.notepad.len() {
            return Err("removed".into());
        }
        let d = s.note_details.get_mut(i).ok_or("removed")?;
        if !d.appearance.pinned {
            return Err("hidden".into());
        }
        (d.appearance.x, d.appearance.y) = (px as f64, py as f64);
        (d.appearance.width, d.appearance.height) = (w as f64, h as f64);
        d.appearance.normalize();
        Ok(())
    });
    if saved.is_err() {
        set_moving(&label, None);
    }
    saved.map(|_| ())
}
/// A requested note size within the limits, in whole physical pixels.
fn resize_bounds(width: f64, height: f64) -> (i32, i32) {
    (width.clamp(MIN_SIZE.0, MAX_SIZE.0).round() as i32, height.clamp(MIN_SIZE.1, MAX_SIZE.1).round() as i32)
}
/// The note window's × (shown only while unlocked): takes that note off the screen, like turning
/// off "Show screen note" in Notepad. Its text, title, lists and style stay, so it can be shown again.
#[tauri::command]
pub fn hide_note(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let i = index(&window)?;
    if !unlocked(&app) {
        return Err("locked".into());
    }
    settings::update(&app, |s| {
        if !unlocked(&app) {
            return Err("locked".into());
        }
        hide_on_screen(s, i)
    })?;
    Ok(())
}
/// Double-click on an unlocked note: opens it in Notepad (main window to the front, that note
/// focused). Nothing about the note changes, and a locked note never gets here.
#[tauri::command]
pub fn edit_note(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let i = index(&window)?;
    if !unlocked(&app) {
        return Err("locked".into());
    }
    if i >= settings::current(&app).notepad.len() {
        return Err("removed".into());
    }
    crate::tray::show_main_window(&app);
    app.emit_to("main", "open-notepad", i).map_err(|e| e.to_string())
}
fn hide_on_screen(s: &mut settings::Settings, i: usize) -> Result<(), String> {
    if i >= s.notepad.len() {
        return Err("removed".into());
    }
    let d = s.note_details.get_mut(i).ok_or("removed")?;
    d.appearance.pinned = false;
    Ok(())
}
/// A drop needs saving only if the note was actually dragged somewhere: an active drag, or a
/// window that is not where it is being dropped.
fn needs_save(window: Option<(i32, i32)>, m: Option<Moving>, dropped: (i32, i32)) -> bool {
    m.is_some_and(|m| m.active) || window != Some(dropped)
}
/// The click-through state last applied to each note window, so it is set only when it changes:
/// re-applying it restyles the native window.
static LOCKED: Mutex<Option<HashMap<String, bool>>> = Mutex::new(None);
fn lock(w: &WebviewWindow, editable: bool) -> Result<(), String> {
    let ignore = !editable;
    let label = w.label().to_string();
    if LOCKED.lock().ok().and_then(|g| g.as_ref().and_then(|m| m.get(&label).copied())) == Some(ignore) {
        return Ok(());
    }
    // Native whole-window hit testing, including transparent pixels, labels and checkboxes.
    let result = w.set_ignore_cursor_events(ignore).map_err(|e| e.to_string());
    if let Ok(mut g) = LOCKED.lock() {
        let map = g.get_or_insert_with(HashMap::new);
        // A failure leaves the state unknown, so it is applied again next time.
        if result.is_ok() { map.insert(label, ignore) } else { map.remove(&label) };
    }
    result
}
fn forget_lock(label: &str) {
    if let Ok(mut g) = LOCKED.lock()
        && let Some(map) = g.as_mut()
    {
        map.remove(label);
    }
}
/// Left, top, width and height, in physical pixels.
type Area = (f64, f64, f64, f64);
/// The monitor a note belongs to: the one it covers most, or the nearest one when it is off them all.
fn monitor_for(monitors: &[Area], note: Area) -> Option<usize> {
    // Length shared along one axis; negative: the gap between them.
    let shared = |a: f64, a_len: f64, b: f64, b_len: f64| (a + a_len).min(b + b_len) - a.max(b);
    let mut best: Option<(usize, f64, f64)> = None;
    for (i, m) in monitors.iter().enumerate() {
        let (w, h) = (shared(note.0, note.2, m.0, m.2), shared(note.1, note.3, m.1, m.3));
        let overlap = w.max(0.) * h.max(0.);
        let distance = (-w).max(0.).hypot((-h).max(0.));
        if best.is_none_or(|(_, o, d)| overlap > o || (overlap == o && distance < d)) {
            best = Some((i, overlap, distance));
        }
    }
    best.map(|(i, ..)| i)
}
fn fit(w: &WebviewWindow, a: &Appearance) -> Result<(), String> {
    let monitors = w.available_monitors().map_err(|e| e.to_string())?;
    let ((tx, ty), (tw, th), caught_up) = target_rect(
        moving(w.label()),
        (a.x.round() as i32, a.y.round() as i32),
        (a.width.round() as i32, a.height.round() as i32),
    );
    if caught_up {
        set_moving(w.label(), None);
    }
    let mut x = tx as f64;
    let mut y = ty as f64;
    let mut width = tw as f64;
    let mut height = th as f64;
    let areas: Vec<Area> = monitors
        .iter()
        .map(|m| {
            let (p, z) = (m.position(), m.size());
            (p.x as f64, p.y as f64, z.width as f64, z.height as f64)
        })
        .collect();
    if let Some(m) = monitor_for(&areas, (x, y, width, height)).and_then(|i| monitors.get(i)) {
        let p = m.position();
        let z = m.size();
        width = width.min(z.width as f64);
        height = height.min(z.height as f64);
        x = x.clamp(p.x as f64, p.x as f64 + z.width as f64 - width);
        y = y.clamp(p.y as f64, p.y as f64 + z.height as f64 - height);
    }
    let position = PhysicalPosition::new(x as i32, y as i32);
    let size = PhysicalSize::new(width as u32, height as u32);
    if w.outer_position().ok() != Some(position) {
        w.set_position(position).map_err(|e| e.to_string())?;
    }
    if w.inner_size().ok() != Some(size) {
        w.set_size(size).map_err(|e| e.to_string())?;
    }
    Ok(())
}
pub fn lock_all(app: &AppHandle) {
    for (label, w) in app.webview_windows() {
        if label.starts_with("note-") && lock(&w, false).is_err() {
            let _ = w.hide();
        }
    }
}
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            let s = settings::current(&app);
            let editable = unlocked(&app);
            {
                // Only a note taken off the screen (hidden or deleted) loses its window.
                for (label, w) in app.webview_windows() {
                    if let Ok(i) = identity(&label)
                        && (i >= s.notepad.len() || !s.note_details.get(i).is_some_and(|d| d.appearance.pinned))
                    {
                        set_moving(&label, None);
                        forget_lock(&label);
                        let _ = w.destroy();
                    }
                }
                for (i, _) in s.notepad.iter().enumerate() {
                    let Some(d) = s.note_details.get(i) else { continue };
                    if !d.appearance.pinned {
                        continue;
                    }
                    let mut a = d.appearance.clone();
                    a.normalize();
                    let label = format!("note-{i}");
                    let w = if let Some(w) = app.get_webview_window(&label) {
                        w
                    } else {
                        let Ok(w) =
                            WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html?view=note".into()))
                                .title("LazyPoe2 Note")
                                .visible(false)
                                .transparent(true)
                                .decorations(false)
                                .always_on_top(true)
                                .skip_taskbar(true)
                                .focused(false)
                                .focusable(false)
                                .resizable(false)
                                .shadow(false)
                                .build()
                        else {
                            continue;
                        };
                        if let Ok(h) = w.hwnd() {
                            unsafe {
                                let style = GetWindowLongPtrW(HWND(h.0), GWL_EXSTYLE);
                                SetWindowLongPtrW(HWND(h.0), GWL_EXSTYLE, style | WS_EX_NOACTIVATE.0 as isize);
                            }
                        }
                        w
                    };
                    // Fail closed: never show a window unless native hit testing was configured.
                    if fit(&w, &a).and_then(|_| lock(&w, editable && unlocked(&app))).is_err() {
                        let _ = w.hide();
                        continue;
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
    });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn menu_states_fail_closed() {
        assert!(menu_editable(true, false, true));
        assert!(!menu_editable(false, false, true));
        assert!(!menu_editable(true, true, true));
        assert!(!menu_editable(true, false, false));
        assert!(!menu_editable(false, true, false));
    }
    #[test]
    fn window_identity_rejects_malformed_labels() {
        assert_eq!(identity("note-3").unwrap(), 3);
        assert!(identity("overlay-3").is_err());
        assert!(identity("note-").is_err());
        assert!(identity("note-7-3").is_err());
        assert!(identity("note-+3").is_err());
    }
    #[test]
    fn titles_default_hidden_for_old_settings_and_round_trip() {
        // Saved before titles existed: empty and not shown, everything else kept.
        let s: settings::Settings = serde_json::from_str(
            r#"{"notepad":["a"],"noteDetails":[{"mode":"tasks","lines":[{"text":"x","checked":true,"priority":"high"}]}]}"#,
        )
        .unwrap();
        let d = &s.note_details[0];
        assert_eq!((d.title.as_str(), d.show_title), ("", false));
        assert_eq!(d.mode, "tasks");
        assert!(d.lines[0].checked);
        let titled = NoteDetails { title: "Boss route".into(), show_title: true, ..Default::default() };
        let json = serde_json::to_value(&titled).unwrap();
        assert_eq!(json["showTitle"], true);
        assert_eq!(serde_json::from_value::<NoteDetails>(json).unwrap(), titled);
    }
    #[test]
    fn titles_are_bounded_and_single_line() {
        let mut d = NoteDetails { title: format!("a\nb\t{}", "x".repeat(200)), ..Default::default() };
        d.normalize();
        assert!(d.title.starts_with("abx"));
        assert_eq!(d.title.chars().count(), TITLE_MAX);
    }
    #[test]
    fn closing_a_note_only_takes_it_off_the_screen() {
        let shown = |title: &str| {
            let mut d = NoteDetails { title: title.into(), show_title: true, mode: "tasks".into(), ..Default::default() };
            d.appearance.pinned = true;
            d.appearance.color = "#ff0000".into();
            d
        };
        let mut s = settings::Settings {
            notepad: vec!["first".into(), "second".into()],
            note_details: vec![shown("A"), shown("B")],
            ..Default::default()
        };
        let before = s.clone();
        hide_on_screen(&mut s, 1).unwrap();
        // Only the closed note's on-screen flag changes; the other note and every content stay.
        assert_eq!(s.notepad, before.notepad);
        assert_eq!(s.note_details[0], before.note_details[0]);
        let mut expected = before.note_details[1].clone();
        expected.appearance.pinned = false;
        assert_eq!(s.note_details[1], expected);
        // Shown again later: exactly as it was.
        s.note_details[1].appearance.pinned = true;
        assert_eq!((&s.notepad, &s.note_details), (&before.notepad, &before.note_details));
        assert!(hide_on_screen(&mut s, 5).is_err());
    }
    #[test]
    fn click_without_movement_does_nothing() {
        // Released where the window already is, no drag: nothing is saved.
        assert!(!needs_save(Some((80, 90)), None, (80, 90)));
        let dropped = Moving { x: 80, y: 90, size: None, active: false };
        assert!(!needs_save(Some((80, 90)), Some(dropped), (80, 90)));
        // A real drag is saved, even when dropped back where it started.
        assert!(needs_save(Some((80, 90)), Some(Moving { active: true, ..dropped }), (80, 90)));
        assert!(needs_save(Some((80, 90)), None, (300, 90)));
        // Window position unknown: save rather than lose a move.
        assert!(needs_save(None, None, (80, 90)));
    }
    #[test]
    fn a_drag_is_never_snapped_back_to_the_saved_place() {
        let saved = (80, 80);
        let size = (320, 180);
        // No drag: the saved place.
        assert_eq!(target_rect(None, saved, size), (saved, size, false));
        // Dragging: the pointer's place, whatever is saved; the size stays.
        let dragging = Moving { x: 500, y: 300, size: None, active: true };
        assert_eq!(target_rect(Some(dragging), saved, size), ((500, 300), size, false));
        assert_eq!(target_rect(Some(dragging), (500, 300), size), ((500, 300), size, false));
        // Dropped but not saved yet: still the dropped place.
        let dropped = Moving { active: false, ..dragging };
        assert_eq!(target_rect(Some(dropped), saved, size), ((500, 300), size, false));
        // Saved: the saved place, and the drag is forgotten.
        assert_eq!(target_rect(Some(dropped), (500, 300), size), ((500, 300), size, true));
    }
    #[test]
    fn a_resize_is_never_snapped_back_and_is_forgotten_once_saved() {
        let (saved, size) = ((80, 80), (320, 180));
        // Resizing from the left edge: the window moves and grows, whatever is saved.
        let resizing = Moving { x: 40, y: 80, size: Some((360, 180)), active: true };
        assert_eq!(target_rect(Some(resizing), saved, size), ((40, 80), (360, 180), false));
        // Released, the save not read back yet: still the new rectangle.
        let released = Moving { active: false, ..resizing };
        assert_eq!(target_rect(Some(released), saved, size), ((40, 80), (360, 180), false));
        // Place saved but not the size yet: still not caught up.
        assert_eq!(target_rect(Some(released), (40, 80), size), ((40, 80), (360, 180), false));
        // Both saved: forgotten.
        assert_eq!(target_rect(Some(released), (40, 80), (360, 180)), ((40, 80), (360, 180), true));
    }
    #[test]
    fn a_note_goes_to_the_monitor_it_covers_most_or_the_nearest() {
        // Main screen, one on its left (negative coordinates), one above on the right.
        let monitors = [(0., 0., 1920., 1080.), (-2560., -200., 2560., 1440.), (1920., -1080., 1920., 1080.)];
        let on = |x: f64, y: f64| monitor_for(&monitors, (x, y, 300., 200.));
        // Inside one.
        assert_eq!(on(100., 100.), Some(0));
        assert_eq!(on(-2000., -100.), Some(1));
        assert_eq!(on(2500., -900.), Some(2));
        // Across two: the larger part wins.
        assert_eq!(on(-200., 100.), Some(1));
        assert_eq!(on(-100., 100.), Some(0));
        // Partly off the screens, on a monitor that isn't the first.
        assert_eq!(on(-2700., 300.), Some(1));
        assert_eq!(on(3700., -500.), Some(2));
        // Off them all: the nearest.
        assert_eq!(on(-5000., 0.), Some(1));
        assert_eq!(on(6000., -500.), Some(2));
        assert_eq!(on(1000., 3000.), Some(0));
        assert_eq!(monitor_for(&[], (0., 0., 300., 200.)), None);
    }
    #[test]
    fn resized_notes_stay_within_the_notepad_limits() {
        assert_eq!(resize_bounds(10., 10.), (160, 80));
        assert_eq!(resize_bounds(5000., 5000.), (1600, 1200));
        assert_eq!(resize_bounds(400.4, 250.6), (400, 251));
        // Saved sizes outside the limits (older or hand-edited settings) are brought back too.
        let mut a = Appearance { width: 20., height: 9000., ..Default::default() };
        a.normalize();
        assert_eq!((a.width, a.height), (MIN_SIZE.0, MAX_SIZE.1));
    }
    #[test]
    fn each_note_keeps_its_own_size() {
        let note = |w: f64, h: f64| {
            let mut d = NoteDetails::default();
            d.appearance = Appearance { pinned: true, width: w, height: h, ..Default::default() };
            d
        };
        let s = settings::Settings {
            notepad: vec!["a".into(), "b".into()],
            note_details: vec![note(500., 300.), note(200., 100.)],
            ..Default::default()
        };
        let back: settings::Settings = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
        let sizes: Vec<_> = back.note_details.iter().map(|d| (d.appearance.width, d.appearance.height)).collect();
        assert_eq!(sizes, vec![(500., 300.), (200., 100.)]);
    }
    #[test]
    fn conservative_old_settings() {
        let s: settings::Settings = serde_json::from_str(r#"{"notepad":[" [x] untouched\\n"]}"#).unwrap();
        assert!(s.note_details.is_empty());
        assert_eq!(s.notepad[0], " [x] untouched\\n");
    }
    #[test]
    fn bounds() {
        let mut a = Appearance { size: f64::NAN, background: 9., font: "url(x)".into(), ..Default::default() };
        a.normalize();
        assert_eq!(a.size, 20.);
        assert_eq!(a.background, 1.);
        assert_eq!(a.font, "sans-serif");
    }
    #[test]
    fn persistence() {
        let d = NoteDetails {
            mode: "tasks".into(),
            lines: vec![NoteLine { text: "task".into(), checked: true, priority: "high".into() }],
            ..Default::default()
        };
        let r: NoteDetails = serde_json::from_str(&serde_json::to_string(&d).unwrap()).unwrap();
        assert!(r.lines[0].checked);
        assert_eq!(r.lines[0].priority, "high");
    }
}
