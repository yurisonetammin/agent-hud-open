use serde_json::{json, Value};
use windows_registry::{Key, CURRENT_USER};
const KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
fn expected() -> Result<String, String> {
    let p = std::env::current_exe().map_err(|_| "The installed executable is unavailable")?;
    let p = p.to_str().ok_or("The executable path is invalid")?;
    if p.contains(['\0', '\n', '\r', '"']) {
        return Err("The executable path cannot be registered".into());
    }
    Ok(format!("\"{p}\""))
}
fn enabled(identifier: &str) -> bool {
    CURRENT_USER
        .open(KEY)
        .ok()
        .is_some_and(|key| entry_enabled(&key, identifier))
}
fn entry_enabled(key: &Key, identifier: &str) -> bool {
    key.get_string(identifier)
        .ok()
        .is_some_and(|s| expected().is_ok_and(|current| current == s))
}
pub(super) fn set_login(identifier: &str, enabled: bool) -> Result<(), String> {
    let k = CURRENT_USER
        .create(KEY)
        .map_err(|_| "The current-user startup registry is unavailable")?;
    set_entry(&k, identifier, enabled)
}
fn set_entry(key: &Key, identifier: &str, enabled: bool) -> Result<(), String> {
    if enabled {
        key.set_string(identifier, expected()?)
            .map_err(|_| "The startup entry could not be registered".to_owned())
    } else {
        if key.get_string(identifier).is_ok() {
            key.remove_value(identifier)
                .map_err(|_| "The startup entry could not be removed")?;
        }
        Ok(())
    }
}
pub(super) fn status(identifier: &str) -> Result<Value, String> {
    let enabled = enabled(identifier);
    Ok(
        json!({"platform":"windows","launchAtLogin":{"supported":true,"enabled":enabled,"status":if enabled{"enabled"}else{"disabled"},"notice":"Uses the current-user Run registry entry; Windows runtime validation is pending."}}),
    )
}

/// Launch at login is left to the user here; nothing is registered on first run.
pub(super) fn register_if_never_registered() -> bool {
    false
}

/// PowerShell needs the call operator for a quoted command name; single quotes
/// preserve spaces, dollar signs and backticks, and apostrophes are doubled.
pub(crate) fn client_command_line(arguments: &[String]) -> String {
    format!(
        "& {}",
        arguments
            .iter()
            .map(|argument| format!("'{}'", argument.replace('\'', "''")))
            .collect::<Vec<_>>()
            .join(" ")
    )
}

pub(crate) fn configure_client_command(command: &mut std::process::Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    command.creation_flags(CREATE_NO_WINDOW);
}

/// npm's .cmd launcher owns a node.exe descendant. Killing only cmd.exe would
/// leave a timed-out setup operation running and still changing client files.
pub(crate) fn stop_client(child: &mut std::process::Child) {
    use std::process::{Command, Stdio};
    let mut command = Command::new("taskkill.exe");
    configure_client_command(&mut command);
    let _ = command
        .args(["/PID", &child.id().to_string(), "/T", "/F"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    // Also release/reap the original child if taskkill is unavailable or failed.
    let _ = child.kill();
    let _ = child.wait();
}

/// The temporary directory is already per-user.
pub(crate) fn private_output(_options: &mut std::fs::OpenOptions) {}

pub(super) fn installed_owner() -> Option<std::path::PathBuf> {
    let registered = CURRENT_USER
        .open(r"Software\AgentHUD\Open")
        .ok()?
        .get_string("HookOwner")
        .ok()?;
    let current = std::env::current_exe().ok()?;
    matches_owner(&current, std::path::Path::new(&registered)).then_some(current)
}

fn matches_owner(current: &std::path::Path, registered: &std::path::Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    registered.is_absolute()
        && registered == current
        && registered.file_name().is_some_and(|n| n == "Agent HUD.exe")
        && registered.is_file()
        && registered.ancestors().all(|p| {
            !p.file_name()
                .is_some_and(|n| n.eq_ignore_ascii_case("target"))
                && p.symlink_metadata()
                    .is_ok_and(|m| m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0)
        })
}

pub(crate) fn pick_agent_path(_: &tauri::AppHandle, pick: &str) -> Result<Value, String> {
    let folder = match pick {
        "directory" => true,
        "executable" => false,
        _ => return Err("Unknown agent path".into()),
    };
    // Shell dialogs require a single-threaded apartment. The worker handling
    // the request may already have a different COM threading model.
    std::thread::Builder::new()
        .name("agent-path-picker".into())
        .spawn(move || {
            use windows::Win32::System::Com::{
                CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
            };
            unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok() }
                .map_err(|error| error.to_string())?;
            let result = choose_path(folder);
            unsafe { CoUninitialize() };
            result.map_err(|error| error.to_string())
        })
        .map_err(|error| error.to_string())?
        .join()
        .map_err(|_| "Agent path picker stopped".to_owned())?
}

fn choose_path(folder: bool) -> windows::core::Result<Value> {
    use windows::Win32::{
        Foundation::ERROR_CANCELLED,
        System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_INPROC_SERVER},
        UI::Shell::{
            FileOpenDialog, IFileOpenDialog, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM,
            FOS_FORCESHOWHIDDEN, FOS_NOCHANGEDIR, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
        },
    };
    // All COM interfaces are dropped on the owning thread before CoUninitialize.
    unsafe {
        let dialog: IFileOpenDialog =
            CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        let mode = if folder {
            FOS_PICKFOLDERS
        } else {
            FOS_FILEMUSTEXIST
        };
        dialog.SetOptions(
            dialog.GetOptions()?
                | FOS_FORCEFILESYSTEM
                | FOS_NOCHANGEDIR
                | FOS_FORCESHOWHIDDEN
                | mode,
        )?;
        if let Err(error) = dialog.Show(None) {
            if error.code() == ERROR_CANCELLED.to_hresult() {
                return Ok(Value::Null);
            }
            return Err(error);
        }
        let path = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        let value = path.to_string();
        CoTaskMemFree(Some(path.0.cast()));
        Ok(Value::String(value?))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn installed_owner_requires_an_exact_non_transient_path() {
        let temp = tempfile::tempdir().unwrap();
        let exe = temp.path().join("Agent HUD.exe");
        assert!(!matches_owner(&exe, &exe));
        std::fs::write(&exe, b"fixture").unwrap();
        assert!(matches_owner(&exe, &exe));
        let portable = temp.path().join("portable.exe");
        std::fs::write(&portable, b"fixture").unwrap();
        assert!(!matches_owner(&portable, &exe));
        assert!(!matches_owner(&portable, &portable));
        let build = temp.path().join("TARGET");
        std::fs::create_dir(&build).unwrap();
        let dev = build.join("Agent HUD.exe");
        std::fs::write(&dev, b"fixture").unwrap();
        assert!(!matches_owner(&dev, &dev));
    }

    #[test]
    fn products_keep_independent_startup_entries() {
        // Use a disposable registry key, never the user's real Run entries.
        struct Fixture(String);
        impl Drop for Fixture {
            fn drop(&mut self) {
                let _ = CURRENT_USER.remove_tree(&self.0);
            }
        }
        let temp = tempfile::tempdir().unwrap();
        let fixture = Fixture(format!(
            r"Software\AgentHUDTests\{}",
            temp.path().file_name().unwrap().to_string_lossy()
        ));
        let key = CURRENT_USER.create(&fixture.0).unwrap();
        let public = "app.agenthud.windows";
        let product = "app.agenthud.test";
        set_entry(&key, public, true).unwrap();
        set_entry(&key, product, true).unwrap();
        assert!(entry_enabled(&key, public));
        assert!(entry_enabled(&key, product));
        set_entry(&key, public, false).unwrap();
        assert!(!entry_enabled(&key, public));
        assert!(entry_enabled(&key, product));
    }

    #[test]
    fn copied_setup_command_is_literal_powershell() {
        assert_eq!(
            client_command_line(&[
                "codex".into(),
                "mcp".into(),
                "add".into(),
                "agent-hud".into(),
                "--".into(),
                r"C:\Users\O'Brien\$tools`\Agent HUD.exe".into(),
                "--mcp".into(),
            ]),
            r"& 'codex' 'mcp' 'add' 'agent-hud' '--' 'C:\Users\O''Brien\$tools`\Agent HUD.exe' '--mcp'"
        );
    }

    #[test]
    fn client_setup_executes_a_batch_launcher_with_literal_arguments() {
        let temp = tempfile::tempdir().unwrap();
        let folder = temp.path().join("Client tools");
        std::fs::create_dir(&folder).unwrap();
        let launcher = folder.join("client.cmd");
        std::fs::write(
            &launcher,
            "@echo off\r\nif \"%~1\"==\"expected value\" exit /b 0\r\necho wrong argument\r\nexit /b 7\r\n",
        )
        .unwrap();
        crate::client_cli::run_client(
            &launcher,
            &["expected value".into()],
            temp.path(),
            std::time::Duration::from_secs(5),
        )
        .unwrap();
        assert_eq!(
            crate::client_cli::run_client(
                &launcher,
                &["wrong value".into()],
                temp.path(),
                std::time::Duration::from_secs(5),
            ),
            Err("wrong argument".into())
        );
    }
}
