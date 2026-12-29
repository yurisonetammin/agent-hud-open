//! Per-session Windows desktop inbox checks. Never claims a message: only the
//! target's own completed stop does that, including after a restart.
use super::{valid_name, valid_uuid};
use serde::Deserialize;
use std::path::{Path, PathBuf};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct OptIn {
    executable: PathBuf,
    sessions: Vec<String>,
    #[serde(default)]
    power_shell7: Option<PathBuf>,
    #[serde(default)]
    trae_anchors: std::collections::HashMap<String, TraeAnchor>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TraeAnchor {
    title: String,
    received: String,
}

// Some Electron releases expose their document only to the newer UIA client.
// Never search PATH or launch an arbitrary program named in a session file.
fn interpreter(data: &Path, client: &str) -> Option<PathBuf> {
    let path = data.join(format!("{client}-agent-wake.json"));
    let cfg: OptIn = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    if let Some(sh) = cfg.power_shell7 {
        let root = PathBuf::from(std::env::var_os("ProgramFiles")?)
            .canonicalize()
            .ok()?;
        let exe = sh.canonicalize().ok()?;
        if !sh.is_absolute()
            || exe.file_name()? != "pwsh.exe"
            || !(exe.starts_with(root.join("PowerShell/7"))
                || exe.starts_with(root.join("WindowsApps")))
        {
            return None;
        }
        return Some(exe);
    }
    let root = std::env::var_os("SystemRoot")?;
    Some(PathBuf::from(root).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
}

fn allowed(data: &Path, client: &str, session: &str, request: &str) -> Option<PathBuf> {
    let (exe, uuid) = match client {
        "cursor" => ("Cursor.exe", session),
        "zcode" => ("ZCode.exe", session.strip_prefix("sess_")?),
        "workbuddy" => ("WorkBuddy-app.exe", session),
        "trae-cn" => ("Trae CN.exe", session),
        "trae" => ("Trae.exe", session),
        _ => return None,
    };
    let trae = matches!(client, "trae" | "trae-cn");
    if (!trae && !valid_uuid(uuid)) || !valid_name(request) {
        return None;
    }
    let path = data.join(format!("{client}-agent-wake.json"));
    let cfg: OptIn = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    if trae {
        super::service::desktop_key(super::Provider::Trae, &format!("{client}:{session}"))?;
        let anchor = cfg.trae_anchors.get(session)?;
        let message = anchor.received.strip_prefix("m-")?;
        if message.len() != 12
            || !message.bytes().all(|c| c.is_ascii_hexdigit())
            || anchor.title.trim().is_empty()
            || anchor.title.len() > 512
        {
            return None;
        }
    }
    (cfg.sessions.iter().any(|id| id == session)
        && cfg.executable.is_absolute()
        && cfg
            .executable
            .file_name()?
            .to_str()?
            .eq_ignore_ascii_case(exe))
    .then_some(cfg.executable)
}

pub(super) fn opted_in(data: &Path, key: &str) -> bool {
    let Some((client, id)) = key.split_once("--") else {
        return false;
    };
    allowed(data, client, id, "probe").is_some_and(|exe| exe.is_file())
        && interpreter(data, client).is_some_and(|sh| sh.is_file())
}

pub(super) fn schedule(data: &Path, key: &str, request: &str) {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};
    let Some((client, session)) = key.split_once("--") else {
        return;
    };
    let Some(exe) = allowed(data, client, session, request) else {
        return;
    };
    let Some(sh) = interpreter(data, client) else {
        return;
    };
    let (script, timeout) = if client == "cursor" {
        (include_str!("cursor_wake.ps1"), 22)
    } else {
        (include_str!("desktop_wake.ps1"), 120)
    };
    let mut child = Command::new(sh);
    child
        .creation_flags(0x0800_0000)
        .args([
            "-STA",
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            script,
        ])
        .env("HUD_WAKE_CLIENT", client)
        .env("HUD_CURSOR_APP", exe)
        .env("HUD_CURSOR_SESSION", session)
        .env("HUD_CURSOR_REQUEST", request)
        .env("HUD_CURSOR_DATA", data)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let _ = std::thread::Builder::new()
        .name("desktop-inbox".into())
        .spawn(move || {
            let Ok(mut process) = child.spawn() else {
                return;
            };
            let start = Instant::now();
            while matches!(process.try_wait(), Ok(None)) {
                if start.elapsed() > Duration::from_secs(timeout) {
                    let _ = process.kill();
                    let _ = process.wait();
                    break;
                }
                std::thread::sleep(Duration::from_millis(250));
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trae_requires_the_exact_edition_and_a_pinned_prior_message() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path();
        let session = "abcdef123456abcdef123456";
        let path = data.join("trae-cn-agent-wake.json");
        let exe = data.join("Trae CN.exe");
        let mut cfg = serde_json::json!({"executable":exe, "sessions":[session]});
        std::fs::write(&path, cfg.to_string()).unwrap();
        assert_eq!(allowed(data, "trae-cn", session, "m-1"), None);
        cfg["traeAnchors"] =
            serde_json::json!({(session):{"received":"m-123456abcdef","title":"Test"}});
        std::fs::write(&path, cfg.to_string()).unwrap();
        assert_eq!(allowed(data, "trae-cn", session, "m-1"), Some(exe));
        for (client, id, request) in [
            ("trae", session, "m-1"),
            ("trae-cn", "../escape", "m-1"),
            ("trae-cn", session, "../bad"),
        ] {
            assert_eq!(allowed(data, client, id, request), None);
        }
        use super::super::{service::desktop_key, Provider};
        assert_eq!(desktop_key(Provider::Trae, session), None);
        assert_eq!(
            desktop_key(Provider::Trae, &format!("trae-cn:{session}")),
            Some(format!("trae-cn--{session}"))
        );
    }

    #[test]
    fn opt_in_cannot_start_an_interpreter_in_the_data_folder() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path();
        let exe = data.join("WorkBuddy-app.exe");
        let fake = data.join("pwsh.exe");
        let id = "1e9c5ee1-7112-4fea-91b3-dc91683d92ab";
        for path in [&exe, &fake] {
            std::fs::write(path, []).unwrap();
        }
        std::fs::write(
            data.join("workbuddy-agent-wake.json"),
            serde_json::json!({"executable":exe, "sessions":[id], "powerShell7":fake}).to_string(),
        )
        .unwrap();
        assert_eq!(allowed(data, "workbuddy", id, "m-1"), Some(exe));
        assert!(!opted_in(data, &format!("workbuddy--{id}")));
        assert!(interpreter(data, "workbuddy").is_none());
    }
    #[test]
    fn only_opted_in_exact_agent_ids_can_wake() {
        let dir = tempfile::tempdir().unwrap();
        let id = "1e9c5ee1-7112-4fea-91b3-dc91683d92ab";
        let data = dir.path().join("data");
        std::fs::create_dir(&data).unwrap();
        let path = data.join("cursor-agent-wake.json");
        assert_eq!(allowed(&data, "cursor", id, "m1"), None);
        let exe = dir.path().join("Cursor.exe");
        std::fs::write(
            path,
            serde_json::json!({"executable":exe,"sessions":[id]}).to_string(),
        )
        .unwrap();
        assert_eq!(allowed(&data, "cursor", id, "m1"), Some(exe));
        assert_eq!(allowed(&data, "cursor", id, "../bad"), None);
        assert_eq!(
            allowed(
                &data,
                "cursor",
                "1e9c5ee1-7112-4fea-91b3-dc91683d92ac",
                "m1"
            ),
            None
        );
        assert_eq!(allowed(&data, "cursor", "../other", "m1"), None);
    }

    #[test]
    fn client_app_and_session_must_all_match() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("data");
        std::fs::create_dir(&data).unwrap();
        let id = "1e9c5ee1-7112-4fea-91b3-dc91683d92ab";
        let z = format!("sess_{id}");
        for (client, name, session) in [
            ("workbuddy", "WorkBuddy-app.exe", id),
            ("zcode", "ZCode.exe", z.as_str()),
        ] {
            let key = format!("{client}--{session}");
            let path = data.join(format!("{client}-agent-wake.json"));
            let exe = data.join(name);
            assert!(!opted_in(&data, &key));
            std::fs::write(&exe, b"").unwrap();
            for app in [data.join("other.exe"), exe.clone()] {
                std::fs::write(
                    &path,
                    serde_json::json!({"executable":app,"sessions":[session]}).to_string(),
                )
                .unwrap();
                assert_eq!(opted_in(&data, &key), app == exe);
            }
            assert!(!opted_in(&data, &format!("{client}--other")));
            assert!(allowed(&data, client, session, "../invalid").is_none());
            assert!(allowed(&data, "codebuddy", session, "m-1").is_none());
            std::fs::remove_file(path).unwrap();
            assert!(!opted_in(&data, &key));
        }
    }
}
