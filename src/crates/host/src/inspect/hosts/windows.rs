//! Chromium native messaging hosts on Windows: the manifest lives in Agent
//! HUD's data folder, and each installed browser finds it through
//! `HKCU\Software\<browser>\NativeMessagingHosts\<name>`.
use std::path::{Path, PathBuf};
use windows_registry::CURRENT_USER;

const BROWSERS: &[(&str, &str, &str)] = &[
    ("Google/Chrome", r"Software\Google\Chrome", "chrome.exe"),
    (
        "Google/Chrome Beta",
        r"Software\Google\Chrome Beta",
        "chrome.exe",
    ),
    ("Chromium", r"Software\Chromium", "chrome.exe"),
    ("Microsoft/Edge", r"Software\Microsoft\Edge", "msedge.exe"),
    (
        "BraveSoftware/Brave-Browser",
        r"Software\BraveSoftware\Brave-Browser",
        "brave.exe",
    ),
    ("Vivaldi", r"Software\Vivaldi", "vivaldi.exe"),
];

pub(super) fn folders(_home: &Path) -> Vec<PathBuf> {
    let Ok(data) = agent_hud_runtime::local_tools_directory() else {
        return Vec::new();
    };
    let folder = data.join("inspect").join("hosts");
    if std::fs::create_dir_all(&folder).is_ok() {
        vec![folder]
    } else {
        Vec::new()
    }
}

/// Bundle-like names Settings already uses, Chrome first, for browsers
/// whose program is installed.
pub(super) fn browsers() -> Vec<&'static str> {
    BROWSERS
        .iter()
        .filter(|(folder, _, exe)| installed(folder, exe))
        .map(|(_, _, exe)| match *exe {
            "msedge.exe" => "com.microsoft.edgemac",
            "brave.exe" => "com.brave.Browser",
            "vivaldi.exe" => "com.vivaldi.Vivaldi",
            _ => "com.google.Chrome",
        })
        .collect()
}

/// Points every installed Chromium browser at `manifest`. A browser that is
/// not installed is left alone. Failure to write one key does not stop the
/// others.
pub(super) fn register(manifest: &Path) {
    let Some(path) = manifest.to_str() else {
        return;
    };
    for (folder, key, exe) in BROWSERS {
        if !installed(folder, exe) {
            continue;
        }
        let path_key = format!(r"{key}\NativeMessagingHosts\{}", super::NAME);
        if let Ok(entry) = CURRENT_USER.create(&path_key) {
            let _ = entry.set_string("", path);
        }
    }
}

fn installed(folder: &str, exe: &str) -> bool {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let roaming = std::env::var_os("APPDATA").map(PathBuf::from);
    [local, roaming].into_iter().flatten().any(|root| {
        root.join(folder).is_dir()
            || root.join("Programs").join(exe).is_file()
            || program_files(exe)
    })
}

fn program_files(exe: &str) -> bool {
    ["ProgramFiles", "ProgramFiles(x86)"]
        .into_iter()
        .filter_map(std::env::var_os)
        .any(|root| {
            let root = PathBuf::from(root);
            root.join("Google/Chrome/Application").join(exe).is_file()
                || root.join("Microsoft/Edge/Application").join(exe).is_file()
                || root
                    .join("BraveSoftware/Brave-Browser/Application")
                    .join(exe)
                    .is_file()
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chrome_and_edge_keys_are_named() {
        assert!(BROWSERS
            .iter()
            .any(|(_, key, _)| *key == r"Software\Google\Chrome"));
        assert!(BROWSERS
            .iter()
            .any(|(_, key, _)| *key == r"Software\Microsoft\Edge"));
    }
}
