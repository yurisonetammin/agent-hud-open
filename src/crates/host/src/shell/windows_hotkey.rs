//! Global shortcuts through RegisterHotKey: the clipboard window's key
//! (Alt+Z unless Settings names another). A message-only window receives
//! WM_HOTKEY on its own thread so Tauri's windows need no subclass.
use std::sync::{Mutex, OnceLock, PoisonError};
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
    MOD_SHIFT, MOD_WIN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, PeekMessageW, RegisterClassW,
    TranslateMessage, HWND_MESSAGE, MSG, PM_REMOVE, WINDOW_EX_STYLE, WINDOW_STYLE, WM_HOTKEY,
    WNDCLASSW,
};

static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
static CLIP: Mutex<Option<(u32, u32)>> = Mutex::new(None);
const CLIP_ID: i32 = 2;

pub fn install(app: &tauri::AppHandle) {
    if APP.set(app.clone()).is_err() {
        return;
    }
    std::thread::Builder::new()
        .name("agenthud-hotkey".into())
        .spawn(message_loop)
        .ok();
}

pub(super) fn set_clip(app: &tauri::AppHandle, shortcut: Option<crate::inspect::Shortcut>) {
    let wanted =
        shortcut.and_then(|shortcut| Some((virtual_key(&shortcut.code)?, modifiers(&shortcut))));
    let mut held = CLIP.lock().unwrap_or_else(PoisonError::into_inner);
    *held = wanted;
    drop(held);
    let _ = app.run_on_main_thread(|| {});
}

fn modifiers(shortcut: &crate::inspect::Shortcut) -> u32 {
    let mut bits = MOD_NOREPEAT.0;
    if shortcut.command {
        bits |= MOD_WIN.0;
    }
    if shortcut.control {
        bits |= MOD_CONTROL.0;
    }
    if shortcut.option {
        bits |= MOD_ALT.0;
    }
    if shortcut.shift {
        bits |= MOD_SHIFT.0;
    }
    bits
}

fn virtual_key(code: &str) -> Option<u32> {
    if let Some(letter) = code.strip_prefix("Key") {
        let [byte] = letter.as_bytes() else {
            return None;
        };
        return byte.is_ascii_uppercase().then_some(u32::from(*byte));
    }
    if let Some(digit) = code.strip_prefix("Digit") {
        let [byte] = digit.as_bytes() else {
            return None;
        };
        return byte.is_ascii_digit().then_some(u32::from(*byte));
    }
    if let Some(number) = code.strip_prefix('F') {
        let number: u32 = number.parse().ok()?;
        return (1..=12).contains(&number).then_some(0x70 + number - 1);
    }
    Some(match code {
        "Space" => 0x20,
        "Minus" => 0xBD,
        "Equal" => 0xBB,
        "BracketLeft" => 0xDB,
        "BracketRight" => 0xDD,
        "Backslash" => 0xDC,
        "Semicolon" => 0xBA,
        "Quote" => 0xDE,
        "Comma" => 0xBC,
        "Period" => 0xBE,
        "Slash" => 0xBF,
        "Backquote" => 0xC0,
        _ => return None,
    })
}

fn message_loop() {
    unsafe {
        let class = WNDCLASSW {
            lpfnWndProc: Some(wndproc),
            lpszClassName: w!("AgentHudHotkey"),
            ..Default::default()
        };
        let _ = RegisterClassW(&class);
        let hwnd = CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            w!("AgentHudHotkey"),
            w!("Agent HUD hotkey"),
            WINDOW_STYLE::default(),
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            None,
            None,
        );
        let Ok(hwnd) = hwnd else {
            return;
        };
        let mut registered = None;
        loop {
            let want = *CLIP.lock().unwrap_or_else(PoisonError::into_inner);
            if want != registered {
                let _ = UnregisterHotKey(Some(hwnd), CLIP_ID);
                registered = None;
                if let Some((vk, mods)) = want {
                    if RegisterHotKey(Some(hwnd), CLIP_ID, HOT_KEY_MODIFIERS(mods), vk).is_ok() {
                        registered = want;
                    }
                }
            }
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, Some(hwnd), 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
    }
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if msg == WM_HOTKEY && wparam.0 as i32 == CLIP_ID {
        if let Some(app) = APP.get() {
            crate::inspect::summon(app);
        }
        return LRESULT(0);
    }
    unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alt_z_maps_to_the_windows_virtual_key() {
        assert_eq!(virtual_key("KeyZ"), Some(u32::from(b'Z')));
        assert_eq!(virtual_key("Digit1"), Some(u32::from(b'1')));
        assert_eq!(virtual_key("F2"), Some(0x71));
        assert_eq!(virtual_key("NoSuch"), None);
        let shortcut = crate::inspect::Shortcut::parse("Alt+KeyZ").unwrap();
        assert_eq!(modifiers(&shortcut) & MOD_ALT.0, MOD_ALT.0);
    }
}
