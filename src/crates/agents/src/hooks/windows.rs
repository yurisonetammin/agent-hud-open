//! Windows launch forms with explicit documented argv/shell contracts. A client
//! whose Windows launch is unsupported is refused instead of getting a POSIX
//! command there.
use super::configuration::{configuration, patch_configuration};
use super::{hooks_of, Launch, Layout};
use serde_json::{json, Value};

/// Render one handler using the client's Windows launch contract. Both public
/// callbacks and product-specific callbacks use this representation.
pub fn windows_hook_handler(source: &str, flag: &str, executable: &str) -> Result<Value, String> {
    let (source, hooks) = hooks_of(source)?;
    if executable.is_empty() || executable.contains(['\r', '\n', '\0']) {
        return Err("The Windows hook executable path is invalid".into());
    }
    if !flag.starts_with("--")
        || flag.len() <= 2
        || !flag
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'-')
    {
        return Err("The Windows hook flag is invalid".into());
    }
    match hooks.launch.windows.value() {
        Some(Launch::Command) if source == "droid" => Ok(json!({
            "type": "command",
            "command": cmd_call(executable, flag, source)?
        })),
        Some(Launch::Command) if source == "devin" => Ok(json!({
            "type": "command",
            "command": format!(
                "'{}' {flag} {source}",
                executable.replace('\\', "/").replace('\'', "'\\''")
            )
        })),
        Some(Launch::Command) => Ok(json!({
            "type": "command",
            "command": format!("'{}' {flag} {source}", executable.replace('\'', "'\\''"))
        })),
        Some(Launch::CommandArgs) => Ok(json!({
            "type": "command", "command": executable, "args": [flag, source]
        })),
        Some(Launch::Process) => Ok(json!({
            "type": "process", "command": executable, "args": [flag, source]
        })),
        Some(Launch::ExecArgs) => Ok(json!({"exec": executable, "args": [flag, source]})),
        Some(Launch::PowerShell) if matches!(hooks.layout, Layout::Handlers(_)) => Ok(json!({
            "type": "command",
            "command": powershell_call(executable, flag, source)
        })),
        Some(Launch::PowerShell) => Ok(json!({
            "type": "command",
            "command": format!("'{}' {flag} {source}", executable.replace('\'', "'\\''")),
            "commandWindows": powershell(executable, flag, source)
        })),
        _ => Err(format!("{source} has no verified Windows hook launch contract; its configuration was not changed")),
    }
}

pub fn patch_configuration_for_windows(
    source: &str,
    flag: &str,
    current: &Value,
    executable: Option<&str>,
) -> Result<Value, String> {
    let description = configuration(source, flag)?;
    let source = description.source.as_str();
    let (_, hooks) = hooks_of(source)?;
    let launch = hooks.launch.windows.value();
    if launch.is_none() && executable.is_some() {
        return Err(format!("{source} has no verified Windows hook launch contract; its configuration was not changed"));
    }
    // A client launched with `exec` lists its handlers under the event;
    // Cursor lists the handlers themselves; the others group them.
    let exec = matches!(launch, Some(Launch::ExecArgs));
    let flat = matches!(hooks.layout, Layout::Handlers(_));
    let nested = matches!(hooks.layout, Layout::NestedGroups);
    let mut current = current.clone();
    // Reduce only our exact argument-list handlers (`exec` or `command` with
    // our flag and client) to the same owned-command model used for
    // install/update/uninstall. Foreign ones stay untouched.
    for event in &description.events {
        if let Some(groups) = event_groups(&mut current, nested, event) {
            if exec {
                for handler in groups {
                    normalize(handler, source, flag, "bash");
                }
            } else if flat {
                for handler in groups {
                    normalize_powershell(handler, source, flag);
                    normalize(handler, source, flag, "command");
                }
            } else {
                for group in groups {
                    if let Some(handlers) = group.get_mut("hooks").and_then(Value::as_array_mut) {
                        for handler in handlers {
                            normalize(handler, source, flag, "command");
                        }
                    }
                }
            }
        }
    }
    let marker =
        executable.map(|path| format!("'{}' {flag} {source}", path.replace('\'', "'\\''")));
    let mut updated = patch_configuration(source, flag, &current, marker.as_deref())?;
    let Some(executable) = executable else {
        return Ok(updated);
    };
    let windows_handler = windows_hook_handler(source, flag, executable)?;
    for event in &description.events {
        if let Some(groups) = event_groups(&mut updated, nested, event) {
            if exec {
                for handler in groups {
                    if handler["bash"].as_str() == marker.as_deref() {
                        let fields = handler.as_object_mut().unwrap();
                        fields.remove("bash");
                        fields.remove("powershell");
                        fields.remove("command");
                        fields.extend(windows_handler.as_object().unwrap().clone());
                    }
                }
            } else if flat {
                for handler in groups {
                    if handler["command"].as_str() != marker.as_deref() {
                        continue;
                    }
                    handler
                        .as_object_mut()
                        .unwrap()
                        .extend(windows_handler.as_object().unwrap().clone());
                }
            } else {
                for group in groups {
                    if let Some(handlers) = group.get_mut("hooks").and_then(Value::as_array_mut) {
                        for handler in handlers {
                            if handler["command"].as_str() != marker.as_deref() {
                                continue;
                            }
                            handler
                                .as_object_mut()
                                .unwrap()
                                .extend(windows_handler.as_object().unwrap().clone());
                        }
                    }
                }
            }
        }
    }
    Ok(updated)
}
/// The groups an event lists in a settings file: under `hooks.events` for a
/// client with a nested layout (ZCode), under `hooks` for the others.
fn event_groups<'a>(root: &'a mut Value, nested: bool, event: &str) -> Option<&'a mut Vec<Value>> {
    let hooks = root.get_mut("hooks")?;
    let events = if nested {
        hooks.get_mut("events")?
    } else {
        hooks
    };
    events.get_mut(event).and_then(Value::as_array_mut)
}
fn normalize(handler: &mut Value, source: &str, flag: &str, key: &str) {
    if handler["args"] != json!([flag, source]) {
        return;
    }
    let path = handler[if key == "bash" { "exec" } else { "command" }]
        .as_str()
        .filter(|p| !p.is_empty())
        .map(str::to_owned);
    let Some(path) = path else {
        return;
    };
    let Some(fields) = handler.as_object_mut() else {
        return;
    };
    fields.remove("exec");
    fields.remove("args");
    // An argument-list handler keeps its own runner only until the owned
    // command replaces it; a `process` one would otherwise carry a shell
    // command it cannot start.
    if fields.get("type").and_then(Value::as_str) == Some("process") {
        fields.insert("type".into(), json!("command"));
    }
    fields.insert(key.into(), json!(format!("'{path}' {flag} {source}")));
}
/// A command `cmd.exe` can run: the executable in double quotes.
fn cmd_call(executable: &str, flag: &str, source: &str) -> Result<String, String> {
    if executable.contains('"') {
        return Err("The Windows hook executable path is invalid".into());
    }
    Ok(format!("\"{executable}\" {flag} {source}"))
}

/// The command a text-settings client stores on Windows.
pub fn windows_text_command(source: &str, flag: &str, executable: &str) -> Result<String, String> {
    let (source, hooks) = hooks_of(source)?;
    if executable.is_empty() || executable.contains(['\r', '\n', '\0', '"']) {
        return Err("The Windows hook executable path is invalid".into());
    }
    match (source, hooks.launch.windows.value()) {
        ("kimi" | "droid", Some(_)) => cmd_call(executable, flag, source),
        ("hermes", Some(_)) => cmd_call(&executable.replace('\\', "/"), flag, source),
        (_, Some(_)) => Ok(format!(
            "'{}' {flag} {source}",
            executable.replace('\'', "'\\''")
        )),
        (_, None) => Err(format!(
            "{source} has no verified Windows hook launch contract; its configuration was not changed"
        )),
    }
}

/// Cursor on Windows runs `command` through PowerShell, so the handler is
/// the call operator with the executable in single quotes.
fn powershell_call(executable: &str, flag: &str, source: &str) -> String {
    format!("& '{}' {flag} {source}", executable.replace('\'', "''"))
}
/// Reduce a Cursor PowerShell handler Agent HUD wrote to the POSIX marker
/// `patch_configuration` owns. Foreign PowerShell stays as it is.
fn normalize_powershell(handler: &mut Value, source: &str, flag: &str) {
    let Some(command) = handler["command"].as_str() else {
        return;
    };
    let Some(rest) = command.strip_prefix("& '") else {
        return;
    };
    let Some((quoted, tail)) = rest.split_once("' ") else {
        return;
    };
    if tail != format!("{flag} {source}") {
        return;
    }
    let path = quoted.replace("''", "'");
    if path.is_empty() {
        return;
    }
    if let Some(fields) = handler.as_object_mut() {
        fields.insert(
            "command".into(),
            json!(format!("'{}' {flag} {source}", path.replace('\'', "'\\''"))),
        );
    }
}
fn powershell(executable: &str, flag: &str, source: &str) -> String {
    use base64::Engine;
    let script = format!(
        "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); & '{}' {flag} {source}",
        executable.replace('\'', "''")
    );
    let bytes = script
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect::<Vec<_>>();
    format!(
        "powershell.exe -NoLogo -NoProfile -NonInteractive -EncodedCommand {}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;

    #[test]
    fn remote_callbacks_use_the_same_windows_launch_contract() {
        let executable = r"C:\Users\O'Brien\Agent HUD.exe";
        let claude = windows_hook_handler("claude", "--remote-hook", executable).unwrap();
        assert_eq!(claude["command"], executable);
        assert_eq!(claude["args"], json!(["--remote-hook", "claude"]));
        let codex = windows_hook_handler("codex", "--remote-hook", executable).unwrap();
        let encoded = codex["commandWindows"]
            .as_str()
            .unwrap()
            .split_whitespace()
            .last()
            .unwrap();
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .unwrap();
        let words = bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|bytes| u16::from_le_bytes(*bytes))
            .collect::<Vec<_>>();
        let script = String::from_utf16(&words).unwrap();
        assert!(script.ends_with("& 'C:\\Users\\O''Brien\\Agent HUD.exe' --remote-hook codex"));
        assert!(windows_hook_handler("codex", "--remote-hook; exit", executable).is_err());
        assert!(windows_hook_handler("claude", "--remote-hook", "bad\npath").is_err());
    }

    /// WorkBuddy runs hooks through Git Bash on Windows, so its handler is the
    /// same POSIX command line as on macOS, with no PowerShell or args form.
    #[test]
    fn a_posix_command_client_launches_through_git_bash_on_windows() {
        let executable = r"C:\Users\O'Brien\Agent HUD.exe";
        let workbuddy = windows_hook_handler("workbuddy", "--permission-hook", executable).unwrap();
        assert_eq!(workbuddy["type"], "command");
        assert_eq!(
            workbuddy["command"],
            r"'C:\Users\O'\''Brien\Agent HUD.exe' --permission-hook workbuddy"
        );
        assert!(workbuddy.get("commandWindows").is_none());
        assert!(workbuddy.get("args").is_none());
    }

    /// ZCode starts a `process` handler from its argument list, with no shell
    /// to quote for: a path with an apostrophe in it goes in as it is.
    #[test]
    fn a_process_client_launches_from_its_arguments_on_windows() {
        let executable = r"C:\Users\O'Brien\Agent HUD.exe";
        let zcode = windows_hook_handler("zcode", "--permission-hook", executable).unwrap();
        assert_eq!(
            zcode,
            json!({
                "type": "process",
                "command": executable,
                "args": ["--permission-hook", "zcode"],
            })
        );
    }

    /// Cursor lists handlers under the event and runs `command` through
    /// PowerShell. A nested `hooks` group is not Cursor's layout.
    #[test]
    fn cursor_windows_handlers_are_powershell_and_keep_foreign_ones() {
        let executable = r"C:\Users\O'Brien\Agent HUD.exe";
        let handler = windows_hook_handler("cursor", "--completion-hook", executable).unwrap();
        assert_eq!(handler["type"], "command");
        assert_eq!(
            handler["command"],
            r"& 'C:\Users\O''Brien\Agent HUD.exe' --completion-hook cursor"
        );
        assert!(handler.get("commandWindows").is_none());
        assert!(handler.get("args").is_none());
        let current = json!({
            "version": 1,
            "hooks": {
                "stop": [
                    {"command": r"& 'E:\tools\keep.py'", "timeout": 2},
                    {"command": "& 'C:\\Old\\Agent HUD.exe' --completion-hook cursor", "timeout": 5}
                ]
            }
        });
        let installed = patch_configuration_for_windows(
            "cursor",
            "--completion-hook",
            &current,
            Some(executable),
        )
        .unwrap();
        let stop = installed["hooks"]["stop"].as_array().unwrap();
        assert_eq!(stop[0]["command"], r"& 'E:\tools\keep.py'");
        assert!(stop.iter().any(|handler| handler["command"]
            == r"& 'C:\Users\O''Brien\Agent HUD.exe' --completion-hook cursor"));
        assert_eq!(
            stop.iter()
                .filter(|handler| handler["command"]
                    .as_str()
                    .is_some_and(|command| command.ends_with(" --completion-hook cursor")))
                .count(),
            1
        );
        let removed =
            patch_configuration_for_windows("cursor", "--completion-hook", &installed, None)
                .unwrap();
        let kept = removed["hooks"]["stop"].as_array().unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0]["command"], r"& 'E:\tools\keep.py'");
        let trae = windows_hook_handler("trae", "--completion-hook", executable).unwrap();
        assert!(trae["commandWindows"]
            .as_str()
            .is_some_and(|command| command.contains("powershell.exe")));
        let droid = windows_hook_handler("droid", "--permission-hook", executable).unwrap();
        assert_eq!(
            droid["command"],
            r#""C:\Users\O'Brien\Agent HUD.exe" --permission-hook droid"#
        );
        let kimi = windows_text_command("kimi", "--completion-hook", executable).unwrap();
        assert_eq!(
            kimi,
            r#""C:\Users\O'Brien\Agent HUD.exe" --completion-hook kimi"#
        );
        assert!(windows_text_command("antigravity", "--completion-hook", executable).is_err());
        let again = patch_configuration_for_windows(
            "cursor",
            "--completion-hook",
            &installed,
            Some(executable),
        )
        .unwrap();
        assert_eq!(again, installed);
    }
}
