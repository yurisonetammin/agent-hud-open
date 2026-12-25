//! The Windows clipboard. Watching it reads only the sequence number and the
//! formats a copy holds; the words, the picture or the files are read when
//! the person points at the bubble. Copies a password manager marks with
//! `ExcludeClipboardContentFromMonitorProcessing` stay hidden.
use super::{ClipKind, FrontApp};
use std::sync::Mutex;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{HANDLE, HGLOBAL};
use windows::Win32::Graphics::Gdi::{BITMAPINFOHEADER, BI_BITFIELDS, BI_RGB};
use windows::Win32::System::DataExchange::{
    CloseClipboard, GetClipboardData, GetClipboardSequenceNumber, IsClipboardFormatAvailable,
    OpenClipboard, RegisterClipboardFormatW,
};
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{CF_DIB, CF_HDROP, CF_UNICODETEXT};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId,
};

static CLIPBOARD: Mutex<()> = Mutex::new(());

const HIDDEN: [&str; 3] = [
    "ExcludeClipboardContentFromMonitorProcessing",
    "CanIncludeInClipboardHistory",
    "Clipboard Viewer Ignore",
];

pub(crate) fn change_count() -> Option<i64> {
    let count = unsafe { GetClipboardSequenceNumber() };
    if count != 0 {
        return Some(i64::from(count));
    }
    // Zero is the sequence at session start, and also what the API returns
    // when this process has no WINSTA_ACCESSCLIPBOARD access. Opening the
    // clipboard tells those two cases apart.
    let _guard = CLIPBOARD.lock().ok()?;
    Open::now().map(|_| 0)
}

pub(crate) fn peek() -> Option<ClipKind> {
    let _guard = CLIPBOARD.lock().ok()?;
    let _open = Open::now()?;
    if hidden() {
        return None;
    }
    kind_now()
}

pub(crate) fn text() -> Option<String> {
    let _guard = CLIPBOARD.lock().ok()?;
    let _open = Open::now()?;
    if hidden() {
        return None;
    }
    let handle = unsafe { GetClipboardData(CF_UNICODETEXT.0 as u32) }.ok()?;
    let bytes = locked(handle)?;
    let units: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| u16::from_le_bytes(*pair))
        .take_while(|unit| *unit != 0)
        .collect();
    String::from_utf16(&units)
        .ok()
        .filter(|text| !text.is_empty())
}

pub(crate) fn image_png() -> Option<Vec<u8>> {
    let _guard = CLIPBOARD.lock().ok()?;
    let _open = Open::now()?;
    if hidden() {
        return None;
    }
    if let Some(png) = format_bytes("PNG") {
        if png.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) {
            return Some(png);
        }
    }
    dib_png(&format_bytes_id(CF_DIB.0 as u32)?)
}

pub(crate) fn files() -> Vec<String> {
    let Ok(_guard) = CLIPBOARD.lock() else {
        return Vec::new();
    };
    let Some(_open) = Open::now() else {
        return Vec::new();
    };
    if hidden() {
        return Vec::new();
    }
    let Ok(handle) = (unsafe { GetClipboardData(CF_HDROP.0 as u32) }) else {
        return Vec::new();
    };
    let drop = HDROP(handle.0);
    let count = unsafe { DragQueryFileW(drop, 0xFFFFFFFF, None) };
    (0..count)
        .filter_map(|index| {
            let needed = unsafe { DragQueryFileW(drop, index, None) } as usize;
            if needed == 0 {
                return None;
            }
            let mut buf = vec![0u16; needed + 1];
            let written = unsafe { DragQueryFileW(drop, index, Some(&mut buf)) } as usize;
            (written > 0).then(|| String::from_utf16_lossy(&buf[..written]))
        })
        .collect()
}

pub(crate) fn front_app() -> Option<FrontApp> {
    let window = unsafe { GetForegroundWindow() };
    if window.0.is_null() {
        return None;
    }
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(window, Some(&mut pid)) };
    if pid == 0 {
        return None;
    }
    let mut title = [0u16; 256];
    let titled = unsafe { GetWindowTextW(window, &mut title) };
    let name = if titled > 0 {
        String::from_utf16_lossy(&title[..titled as usize])
    } else {
        image_name(pid).unwrap_or_else(|| format!("pid {pid}"))
    };
    Some(FrontApp {
        name,
        id: image_name(pid),
    })
}

fn kind_now() -> Option<ClipKind> {
    let has = |id: u32| unsafe { IsClipboardFormatAvailable(id) }.is_ok();
    kind_of(
        has(CF_HDROP.0 as u32),
        has(CF_DIB.0 as u32) || format_available("PNG"),
        has(CF_UNICODETEXT.0 as u32),
    )
}

fn kind_of(files: bool, image: bool, text: bool) -> Option<ClipKind> {
    if files {
        Some(ClipKind::Files)
    } else if image {
        Some(ClipKind::Image)
    } else if text {
        Some(ClipKind::Text)
    } else {
        None
    }
}

fn hidden() -> bool {
    HIDDEN.iter().any(|name| {
        let id = format_id(name);
        id != 0 && unsafe { IsClipboardFormatAvailable(id) }.is_ok()
    })
}

fn format_available(name: &str) -> bool {
    let id = format_id(name);
    id != 0 && unsafe { IsClipboardFormatAvailable(id) }.is_ok()
}

fn format_id(name: &str) -> u32 {
    let wide: Vec<u16> = name.encode_utf16().chain([0]).collect();
    unsafe { RegisterClipboardFormatW(PCWSTR(wide.as_ptr())) }
}

fn format_bytes(name: &str) -> Option<Vec<u8>> {
    format_bytes_id(format_id(name))
}

fn format_bytes_id(id: u32) -> Option<Vec<u8>> {
    if id == 0 {
        return None;
    }
    let handle = unsafe { GetClipboardData(id) }.ok()?;
    locked(handle)
}

fn locked(handle: HANDLE) -> Option<Vec<u8>> {
    let global = HGLOBAL(handle.0);
    let size = unsafe { GlobalSize(global) };
    if size == 0 {
        return None;
    }
    let pointer = unsafe { GlobalLock(global) };
    if pointer.is_null() {
        return None;
    }
    let bytes = unsafe { std::slice::from_raw_parts(pointer.cast::<u8>(), size) }.to_vec();
    let _ = unsafe { GlobalUnlock(global) };
    Some(bytes)
}

fn image_name(pid: u32) -> Option<String> {
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?;
    let mut buf = [0u16; 512];
    let mut len = buf.len() as u32;
    let ok = unsafe {
        QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
    };
    let _ = unsafe { windows::Win32::Foundation::CloseHandle(handle) };
    ok.ok()?;
    let path = String::from_utf16_lossy(&buf[..len as usize]);
    std::path::Path::new(&path)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
}

fn dib_png(dib: &[u8]) -> Option<Vec<u8>> {
    if dib.len() < std::mem::size_of::<BITMAPINFOHEADER>() {
        return None;
    }
    let header = unsafe { std::ptr::read_unaligned(dib.as_ptr().cast::<BITMAPINFOHEADER>()) };
    let width = header.biWidth;
    let height = header.biHeight.abs();
    if width <= 0 || height <= 0 || header.biBitCount != 32 && header.biBitCount != 24 {
        return None;
    }
    if header.biCompression != BI_RGB.0 && header.biCompression != BI_BITFIELDS.0 {
        return None;
    }
    let stride = ((width * i32::from(header.biBitCount) + 31) / 32) * 4;
    let offset = header.biSize as usize
        + if header.biCompression == BI_BITFIELDS.0 {
            12
        } else {
            0
        };
    let pixels = dib.get(offset..)?;
    if pixels.len() < (stride as usize).saturating_mul(height as usize) {
        return None;
    }
    let mut rgba = vec![0u8; (width * height * 4) as usize];
    let bottom_up = header.biHeight > 0;
    for y in 0..height {
        let src_y = if bottom_up { height - 1 - y } else { y };
        let row = &pixels[(src_y * stride) as usize..];
        for x in 0..width {
            let dest = ((y * width + x) * 4) as usize;
            if header.biBitCount == 32 {
                let at = (x * 4) as usize;
                rgba[dest] = row[at + 2];
                rgba[dest + 1] = row[at + 1];
                rgba[dest + 2] = row[at];
                rgba[dest + 3] = row[at + 3];
            } else {
                let at = (x * 3) as usize;
                rgba[dest] = row[at + 2];
                rgba[dest + 1] = row[at + 1];
                rgba[dest + 2] = row[at];
                rgba[dest + 3] = 255;
            }
        }
    }
    let mut png = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png, width as u32, height as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(&rgba).ok()?;
    }
    Some(png)
}

struct Open;
impl Open {
    fn now() -> Option<Self> {
        for _ in 0..8 {
            if unsafe { OpenClipboard(None) }.is_ok() {
                return Some(Self);
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        None
    }
}
impl Drop for Open {
    fn drop(&mut self) {
        let _ = unsafe { CloseClipboard() };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_win_over_a_picture_and_words() {
        assert_eq!(kind_of(true, true, true), Some(ClipKind::Files));
        assert_eq!(kind_of(false, true, true), Some(ClipKind::Image));
        assert_eq!(kind_of(false, false, true), Some(ClipKind::Text));
        assert_eq!(kind_of(false, false, false), None);
    }

    #[test]
    fn a_tiny_dib_becomes_png() {
        let mut dib = vec![0u8; 40 + 8];
        dib[0] = 40;
        dib[4] = 1;
        dib[8] = 1;
        dib[12] = 1;
        dib[14] = 32;
        dib[40] = 10;
        dib[41] = 20;
        dib[42] = 30;
        dib[43] = 255;
        let png = dib_png(&dib).unwrap();
        assert!(png.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]));
    }

    #[test]
    fn change_count_is_known_on_this_host() {
        if Open::now().is_some() {
            assert!(change_count().is_some());
        } else {
            assert!(change_count().is_none());
        }
    }
}
