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
    // A dev or portable copy must never redirect a browser away from its installed host.
    if crate::HostOptions::installed()
        .canonical_executable
        .is_none()
    {
        return Vec::new();
    }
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
            // A different distribution or the user may already own this entry.
            if entry.get_string("").is_err() {
                let _ = entry.set_string("", path);
            }
        }
    }
}

fn installed(folder: &str, exe: &str) -> bool {
    [
        "LOCALAPPDATA",
        "ProgramFiles",
        "ProgramW6432",
        "ProgramFiles(x86)",
    ]
    .into_iter()
    .filter_map(std::env::var_os)
    .any(|root| contains_browser(Path::new(&root), folder, exe))
}

fn contains_browser(root: &Path, folder: &str, exe: &str) -> bool {
    [root.to_path_buf(), root.join("Programs")]
        .iter()
        .any(|base| base.join(folder).join("Application").join(exe).is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chrome_does_not_register_other_chromium_variants() {
        let temp = tempfile::tempdir().unwrap();
        let app = temp.path().join("Google/Chrome/Application");
        std::fs::create_dir_all(&app).unwrap();
        std::fs::write(app.join("chrome.exe"), b"fixture").unwrap();
        let found: Vec<_> = BROWSERS
            .iter()
            .filter(|(folder, _, exe)| contains_browser(temp.path(), folder, exe))
            .map(|(folder, _, _)| *folder)
            .collect();
        assert_eq!(found, ["Google/Chrome"]);
    }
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
