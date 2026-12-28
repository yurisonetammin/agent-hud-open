//! What Agent HUD's call-note hook (`--call-note-hook`) leaves the app: which
//! session of a client whose calls and environment name no session is calling
//! one of the messaging tools. The client's own `PreToolUse` payload says
//! both — the session and the arguments the relay is about to be asked with —
//! and the note waits in the hook channel's `calls/<pid>/` beside the
//! observers' notes, under each process that may have started the relay.
//! `hooks::mailbox` reads the one the relay's parent names. Nothing is ever
//! guessed: a note is the client's own word, read only for the call it
//! describes.
//!
//! A note is named after the client's id for that call, so the `PostToolUse`
//! of a second call of the same tool in the same session clears its own note
//! and not the first one's. `PostToolUseFailure` clears it too: a call that
//! failed still ends. The folder of a process that is gone is taken when the
//! next note is written, so the folders do not pile up.
use crate::os::ProcessAncestor;
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// The messaging tools a caller is needed for; the descriptors' matcher runs
/// the hook for these alone.
const TOOLS: &[&str] = &["send_message", "start_session"];
/// Notes older than this are pruned when the next one is written: no reader
/// looks past the call that just began, and the folder stays small.
const PRUNE_AFTER: i64 = 600_000;

fn millis(at: SystemTime) -> i64 {
    at.duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// The messaging tool a payload names. Claude-style clients put the MCP
/// server in `tool_name` (`mcp__agent-hud__send_message`). Cursor 3.36 on
/// Windows names the tool `MCP:<tool>` or the bare tool, and puts the server
/// in `mcp_server_name`. Only Agent HUD's own server counts: another
/// server's `send_message` sends no Agent HUD message, and a bare name with
/// no server is the client's own tool.
fn tool(source: &str, payload: &Value) -> Option<&'static str> {
    // TRAE Agent wraps the relay's actual arguments and uses a distinct
    // server prefix. A generic tool with the same name is insufficient.
    if matches!(source, "trae" | "trae-cn") {
        call(payload)?;
        match payload["hook_event_name"].as_str()? {
            "PreToolUse" if payload["tool_input"]["args"].is_object() => {}
            "PostToolUse" => {}
            _ => return None,
        }
        let name = payload["tool_name"].as_str()?;
        let bare = name
            .strip_prefix("mcp__mcp_agent-hud__")
            .or_else(|| name.strip_prefix("mcp__mcp_agent_hud__"))?;
        return TOOLS.iter().copied().find(|&candidate| candidate == bare);
    }
    let native = source == "cursor"
        && matches!(
            payload["hook_event_name"].as_str(),
            Some("beforeMCPExecution" | "afterMCPExecution")
        );
    if native
        && (call(payload).is_none()
            || payload["conversation_id"].as_str().is_none()
            || payload["conversation_id"] != payload["session_id"])
    {
        return None;
    }
    let name = payload["tool_name"].as_str()?;
    let name = name.strip_prefix("MCP:").unwrap_or(name);
    let cursor_reads = ["list_sessions", "list_sent_messages", "get_replies"];
    if let Some(bare) = TOOLS
        .iter()
        .copied()
        .chain(cursor_reads.into_iter().filter(|_| native))
        .find(|&candidate| candidate == name)
    {
        let server = payload["mcp_server_name"].as_str()?;
        return (matches!(server, "agent-hud" | "agent_hud")
            || (native && server == "user-agent-hud"))
            .then_some(bare);
    }
    if native {
        return None;
    }
    let rest = name.strip_prefix("mcp__").unwrap_or(name);
    let (server, bare) = rest.split_once("__")?;
    if server.replace('-', "_") != "agent_hud" || bare.contains("__") {
        return None;
    }
    TOOLS.iter().copied().find(|&candidate| candidate == bare)
}

/// The session a call-note payload names: the client's own reader
/// (`conversation_id` for Cursor), else `session_id`.
fn session_of(source: &str, payload: &Value) -> Option<String> {
    let raw = match agent_hud_agents::hooks::hooks_by_id(source).and_then(|hooks| hooks.session) {
        Some(session) => session(payload)?,
        None => payload["session_id"].as_str()?.to_owned(),
    };
    crate::claude_plugin::valid_name(&raw).then_some(raw)
}

/// The arguments the relay will be asked with. Cursor may send MCP params as
/// a JSON string; the note keeps the parsed object so it matches the call.
fn arguments(payload: &Value) -> Value {
    match &payload["tool_input"] {
        Value::String(text) => {
            serde_json::from_str(text).unwrap_or_else(|_| payload["tool_input"].clone())
        }
        other => other.clone(),
    }
}

/// The client's own id for the call, safe as a file name, if the payload
/// carries one.
fn call(payload: &Value) -> Option<&str> {
    payload["tool_use_id"]
        .as_str()
        .filter(|id| crate::claude_plugin::valid_name(id))
}

/// A note's file name: the client's id for the call when it gives one, so
/// only that call's note is cleared, else the time it was written.
fn call_key(source: &str, session: &str, id: &str) -> String {
    if matches!(source, "trae" | "trae-cn") {
        // Separate agents can reuse a call id under a common relay parent.
        use sha2::{Digest, Sha256};
        return format!("trae-{:x}", Sha256::digest(format!("{session}\0{id}")));
    }
    id.to_owned()
}

/// Every process's calls folder under the channel.
fn folders(data: &Path) -> PathBuf {
    data.join("hook-channel/calls")
}

/// Writes the note for `payload`, a `PreToolUse` of a messaging tool, under
/// each process that may have started the relay. A payload of another event,
/// a tool that sends nothing, or a session the payload does not name safely,
/// writes nothing.
pub(super) fn record(
    data: &Path,
    source: &str,
    payload: &Value,
    parents: &dyn Fn() -> Vec<ProcessAncestor>,
    now: SystemTime,
) -> bool {
    let Some(tool) = tool(source, payload) else {
        return false;
    };
    let Some(raw) = session_of(source, payload) else {
        return false;
    };
    let at = millis(now);
    let session = agent_hud_agents::hooks::session_id(source, &raw);
    let note = json!({
        "tool": tool,
        "arguments": if matches!(source, "trae" | "trae-cn") {
            payload["tool_input"]["args"].clone()
        } else { arguments(payload) },
        "sessionId": session,
        "at": at,
    });
    let file = match call(payload) {
        Some(id) => format!("{}.json", call_key(source, &session, id)),
        None => format!("note-{at}-{}.json", std::process::id()),
    };
    let mut pids = super::entry::ancestor_pids(&parents());
    pids.dedup();
    take_gone(data, &pids);
    let mut written = false;
    for pid in pids {
        let folder = folders(data).join(pid.to_string());
        prune(&folder, at);
        if crate::os::private_directory(&folder).is_ok() {
            written |= write(&folder.join(&file), note.to_string().as_bytes()).is_ok();
        }
    }
    written
}

/// Writes `bytes` to `path` through a private temporary file beside it, so a
/// reader never sees half a note.
fn write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let temporary = path.with_extension(format!("{}.tmp", std::process::id()));
    let written = crate::os::private_file(&temporary, true)
        .and_then(|mut file| file.write_all(bytes))
        .and_then(|()| fs::rename(&temporary, path));
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written
}

/// All copies of the note for this call across the process folders.
fn named(data: &Path, id: &str) -> Vec<PathBuf> {
    let file = format!("{id}.json");
    notes(data)
        .filter(|path| path.file_name().is_some_and(|name| name == file.as_str()))
        .collect()
}

/// Every note under every process's calls folder.
fn notes(data: &Path) -> impl Iterator<Item = PathBuf> {
    fs::read_dir(folders(data))
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.is_dir())
        .flat_map(|folder| {
            fs::read_dir(folder)
                .into_iter()
                .flatten()
                .flatten()
                .map(|note| note.path())
        })
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
}

/// Removes the note a `PostToolUse` or `PostToolUseFailure` names, from every
/// process's calls folder: only the note of that call, so a second call of the
/// same tool in the same session keeps its own. An already cleared call is a
/// no-op. Only an event without a call id can match by tool, session and arguments.
pub(super) fn clear(data: &Path, source: &str, payload: &Value) {
    let Some(tool) = tool(source, payload) else {
        return;
    };
    let Some(raw) = session_of(source, payload) else {
        return;
    };
    let session = agent_hud_agents::hooks::session_id(source, &raw);
    if let Some(id) = call(payload) {
        for path in named(data, &call_key(source, &session, id)) {
            if matches!(source, "trae" | "trae-cn")
                && !fs::read(&path)
                    .ok()
                    .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
                    .is_some_and(|n| n["tool"] == tool && n["sessionId"] == session)
            {
                continue;
            }
            let _ = fs::remove_file(path);
        }
        return;
    }
    let arguments = arguments(payload);
    for path in notes(data) {
        let matched = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
            .is_some_and(|n| {
                n["tool"].as_str() == Some(tool)
                    && n["sessionId"].as_str() == Some(&session)
                    && n["arguments"] == arguments
            });
        if matched {
            let _ = fs::remove_file(&path);
        }
    }
}

/// Takes the calls folders of processes that are gone: no hook runs from such
/// a process again and no relay is started by it, so nothing is written to or
/// read from its folder anymore. The processes the next note goes under stay,
/// and so does a folder not named after a pid.
fn take_gone(data: &Path, keep: &[u32]) {
    let gone = fs::read_dir(folders(data))
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.is_dir())
        .filter_map(|path| {
            let pid = path.file_name()?.to_str()?.parse::<u32>().ok()?;
            Some((path, pid))
        })
        .filter(|(_, pid)| !keep.contains(pid) && !crate::os::process_runs(*pid as i32, None))
        .map(|(path, _)| path)
        .collect::<Vec<_>>();
    for path in gone {
        let _ = fs::remove_dir_all(path);
    }
}

/// Takes the notes of `folder` that no reader can look for anymore.
fn prune(folder: &Path, now: i64) {
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let path = entry.path();
        let stale = path.extension().is_some_and(|ext| ext == "json")
            && fs::read(&path)
                .ok()
                .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
                .and_then(|note| note["at"].as_i64())
                .is_some_and(|at| now - at > PRUNE_AFTER);
        if stale {
            let _ = fs::remove_file(&path);
        }
    }
}

#[cfg(test)]
mod tests;
