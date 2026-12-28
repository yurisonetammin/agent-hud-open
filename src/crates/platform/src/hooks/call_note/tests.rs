use super::*;
use serde_json::json;
use std::time::Duration;

/// The hook's own process, its parent and grandparent: the note goes
/// under each.
fn ancestors() -> Vec<ProcessAncestor> {
    let mine = std::process::id();
    vec![
        ProcessAncestor {
            pid: Some(mine),
            executable: "hook".into(),
            arguments: vec![],
            bundle: None,
        },
        ProcessAncestor {
            pid: Some(5759),
            executable: "app-helper".into(),
            arguments: vec![],
            bundle: None,
        },
        ProcessAncestor {
            pid: Some(5777),
            executable: "app".into(),
            arguments: vec![],
            bundle: None,
        },
    ]
}

fn none() -> Vec<ProcessAncestor> {
    Vec::new()
}

#[test]
fn trae_agent_matches_wrapped_arguments_and_never_guesses_between_shared_sessions() {
    let root = tempfile::tempdir().unwrap();
    let data = root.path().join("data");
    let now = SystemTime::now();
    let note = |id: &str, session: &str, args: Value| {
        json!({
            "hook_event_name":"PreToolUse","session_id":session,"tool_use_id":id,
            "tool_name":"mcp__mcp_agent-hud__send_message","tool_input":{"args":args}
        })
    };
    let args = json!({"to":"codex","text":"one","require_reply":true});
    let caller = |arguments: &Value| {
        crate::hooks::mailbox::caller(&data, 5759, "send_message", arguments, now)
    };
    let mut first = note("call_a", "alpha", args.clone());
    let mut second = note("call_a", "beta", args.clone());
    record(&data, "trae-cn", &first, &ancestors, now);
    assert_eq!(caller(&args).as_deref(), Some("trae-cn:alpha"));
    assert_eq!(caller(&json!({"to":"codex","text":"two"})), None);
    record(&data, "trae-cn", &second, &ancestors, now);
    assert_eq!(caller(&args), None);
    second["hook_event_name"] = json!("PostToolUse");
    clear(&data, "trae", &second);
    assert_eq!(caller(&args), None);
    clear(&data, "trae-cn", &second);
    assert_eq!(caller(&args).as_deref(), Some("trae-cn:alpha"));
    first["hook_event_name"] = json!("PostToolUse");
    clear(&data, "trae-cn", &first);
    assert_eq!(caller(&args), None);
    for (field, bad) in [
        ("tool_name", json!("mcp__mcp_other__send_message")),
        ("tool_input", json!({"args":"wrong"})),
        ("tool_use_id", Value::Null),
    ] {
        let mut payload = note("call_bad", "alpha", args.clone());
        payload[field] = bad;
        record(&data, "trae-cn", &payload, &ancestors, now);
        assert!(wrote(&data, 5759).is_empty());
    }
}

fn wrote(data: &Path, pid: u32) -> Vec<Value> {
    let folder = data.join("hook-channel/calls").join(pid.to_string());
    match fs::read_dir(&folder) {
        Ok(entries) => entries
            .flatten()
            .filter_map(|entry| fs::read(entry.path()).ok())
            .filter_map(|bytes| serde_json::from_slice(&bytes).ok())
            .collect(),
        Err(_) => vec![],
    }
}

fn record_at(data: &Path, parents: &dyn Fn() -> Vec<ProcessAncestor>, payload: Value) {
    record(
        data,
        "workbuddy",
        &payload,
        parents,
        SystemTime::UNIX_EPOCH + Duration::from_millis(1_760_000_000_000),
    );
}

#[test]
fn a_messaging_call_leaves_its_session_under_every_process_that_may_have_started_the_relay() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    let arguments = json!({"to":"workbuddy:other","text":"hi"});
    record_at(
        &data,
        &ancestors,
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_input":arguments,"cwd":"/w"}),
    );
    for pid in [std::process::id(), 5759, 5777] {
        let notes = wrote(&data, pid);
        assert_eq!(notes.len(), 1, "pid {pid}");
        assert_eq!(notes[0]["tool"], "send_message");
        assert_eq!(notes[0]["arguments"], arguments);
        assert_eq!(notes[0]["sessionId"], "workbuddy:conv-3");
        assert_eq!(notes[0]["at"], 1_760_000_000_000i64);
    }
}

#[test]
fn a_cursor_call_names_the_conversation_and_parses_mcp_arguments() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    let arguments = json!({"to":"codex:thread-1","text":"review"});
    record(
        &data,
        "cursor",
        &json!({
            "hook_event_name":"preToolUse",
            "conversation_id":"ca086626-b368-46b5-8492-2c8b493f7e7a",
            "tool_name":"mcp__agent-hud__send_message",
            "tool_input": arguments.to_string(),
            "tool_use_id":"call-cursor-1"
        }),
        &ancestors,
        SystemTime::UNIX_EPOCH + Duration::from_millis(1_760_000_000_000),
    );
    let notes = wrote(&data, 5759);
    assert_eq!(notes.len(), 1);
    assert_eq!(
        notes[0]["sessionId"],
        "cursor:ca086626-b368-46b5-8492-2c8b493f7e7a"
    );
    assert_eq!(notes[0]["arguments"], arguments);
    record(
        &data,
        "cursor",
        &json!({
            "hook_event_name":"preToolUse",
            "tool_name":"mcp__agent-hud__send_message",
            "tool_input": arguments
        }),
        &ancestors,
        SystemTime::UNIX_EPOCH + Duration::from_millis(1_760_000_000_000),
    );
    assert_eq!(wrote(&data, 5759).len(), 1);
}

#[test]
fn a_windows_cursor_worker_call_uses_mcp_server_name_and_the_bare_tool() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    let arguments = json!({"to":"codex:thread-1","text":"review"});
    record(
        &data,
        "cursor",
        &json!({
            "hook_event_name":"preToolUse",
            "conversation_id":"bc-70167d40-593f-58bf-aadc-608fb656112f",
            "tool_name":"MCP:send_message",
            "mcp_server_name":"agent-hud",
            "tool_input": arguments,
            "tool_use_id":"call-cursor-win-1"
        }),
        &ancestors,
        SystemTime::UNIX_EPOCH + Duration::from_millis(1_760_000_000_000),
    );
    let notes = wrote(&data, 5759);
    assert_eq!(notes.len(), 1);
    assert_eq!(
        notes[0]["sessionId"],
        "cursor:bc-70167d40-593f-58bf-aadc-608fb656112f"
    );
    assert_eq!(notes[0]["tool"], "send_message");
    assert_eq!(notes[0]["arguments"], arguments);
    record(
        &data,
        "cursor",
        &json!({
            "hook_event_name":"preToolUse",
            "conversation_id":"bc-other",
            "tool_name":"send_message",
            "mcp_server_name":"agent-hud",
            "tool_input": arguments,
            "tool_use_id":"call-cursor-win-2"
        }),
        &ancestors,
        SystemTime::UNIX_EPOCH + Duration::from_millis(1_760_000_000_000),
    );
    assert_eq!(wrote(&data, 5759).len(), 2);
    record(
        &data,
        "cursor",
        &json!({
            "hook_event_name":"preToolUse",
            "conversation_id":"bc-other",
            "tool_name":"MCP:send_message",
            "mcp_server_name":"slack",
            "tool_input": arguments,
            "tool_use_id":"call-cursor-win-3"
        }),
        &ancestors,
        SystemTime::UNIX_EPOCH + Duration::from_millis(1_760_000_000_000),
    );
    assert_eq!(wrote(&data, 5759).len(), 2);
}

#[test]
fn a_tool_that_sends_nothing_or_a_session_it_does_not_name_safely_writes_nothing() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    for payload in [
        // Another tool, however the client names it.
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__get_hud","tool_input":{}}),
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"Read","tool_input":{}}),
        // Another MCP server's tool of the same name: not Agent HUD's.
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__slack__send_message","tool_input":{}}),
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent_hud_extra__send_message","tool_input":{}}),
        // A bare name is the client's own tool.
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"send_message","tool_input":{}}),
        // Not the tool event at all.
        json!({"hook_event_name":"Stop","session_id":"conv-3"}),
        // A session the payload leaves out, or one unsafe as a file name.
        json!({"hook_event_name":"PreToolUse","tool_name":"mcp__agent-hud__send_message","tool_input":{}}),
        json!({"hook_event_name":"PreToolUse","session_id":"../../conv","tool_name":"mcp__agent-hud__send_message","tool_input":{}}),
        json!({"hook_event_name":"PreToolUse","session_id":"","tool_name":"mcp__agent-hud__send_message","tool_input":{}}),
    ] {
        record_at(&data, &ancestors, payload);
    }
    assert!(wrote(&data, std::process::id()).is_empty());
    assert!(wrote(&data, 5759).is_empty());
}

#[test]
fn a_start_session_call_is_noted_the_same_way_and_no_ancestors_write_nothing() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    record_at(
        &data,
        &none,
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"start_session","tool_input":{}}),
    );
    // No ancestor process, and a bare name that is no Agent HUD server's:
    // nothing is written either way.
    assert!(wrote(&data, std::process::id()).is_empty());
    record_at(
        &data,
        &ancestors,
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"start_session","tool_input":{}}),
    );
    assert!(wrote(&data, std::process::id()).is_empty());
    record_at(
        &data,
        &ancestors,
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__start_session","tool_input":{"text":"hello"},"cwd":"/w"}),
    );
    for pid in [std::process::id(), 5759, 5777] {
        let notes = wrote(&data, pid);
        assert_eq!(notes.len(), 1, "pid {pid}");
        assert_eq!(notes[0]["tool"], "start_session");
        assert_eq!(notes[0]["sessionId"], "workbuddy:conv-3");
    }
}

#[test]
fn the_second_call_of_a_session_keeps_its_note_when_the_first_ends() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    for (id, text) in [("call-1", "one"), ("call-2", "two")] {
        record_at(
            &data,
            &ancestors,
            json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_use_id":id,"tool_input":{"to":"x","text":text},"cwd":"/w"}),
        );
    }
    assert_eq!(wrote(&data, 5759).len(), 2);
    // The first call ends: only its note goes.
    clear(
        &data,
        "workbuddy",
        &json!({"hook_event_name":"PostToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_use_id":"call-1","tool_input":{"to":"x","text":"one"}}),
    );
    let left = wrote(&data, 5759);
    assert_eq!(left.len(), 1);
    assert_eq!(left[0]["arguments"]["text"], "two");
    for pid in [std::process::id(), 5777] {
        assert_eq!(wrote(&data, pid).len(), 1, "pid {pid}");
    }
}

#[test]
fn a_failed_call_clears_its_note_too() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    record_at(
        &data,
        &ancestors,
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_use_id":"call-9","tool_input":{"to":"x"},"cwd":"/w"}),
    );
    assert_eq!(wrote(&data, 5759).len(), 1);
    clear(
        &data,
        "workbuddy",
        &json!({"hook_event_name":"PostToolUseFailure","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_use_id":"call-9","tool_input":{"to":"x"}}),
    );
    for pid in [std::process::id(), 5759, 5777] {
        assert!(wrote(&data, pid).is_empty(), "pid {pid}");
    }
}

#[test]
fn a_note_without_a_call_id_is_cleared_by_its_tool_and_session() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    record_at(
        &data,
        &ancestors,
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_input":{},"cwd":"/w"}),
    );
    assert_eq!(wrote(&data, 5759).len(), 1);
    clear(
        &data,
        "workbuddy",
        &json!({"hook_event_name":"PostToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_input":{}}),
    );
    assert!(wrote(&data, 5759).is_empty());
}

#[test]
fn an_old_note_leaves_when_the_next_one_is_written() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    let folder = data.join("hook-channel/calls/5759");
    // The folder the hook writes into must be this user's own, as the
    // hook makes it: under an elevated token (CI's Windows runner) a
    // plain one belongs to Administrators and is refused.
    crate::os::private_directory(&folder).unwrap();
    let old = folder.join("old.json");
    let fresh = folder.join("fresh.json");
    fs::write(
        &old,
        json!({"tool":"send_message","arguments":{},"sessionId":"workbuddy:a","at":1_759_940_000_000i64}).to_string(),
    )
    .unwrap();
    fs::write(
        &fresh,
        json!({"tool":"send_message","arguments":{},"sessionId":"workbuddy:b","at":1_759_999_400_000i64}).to_string(),
    )
    .unwrap();
    record_at(
        &data,
        &ancestors,
        json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_input":{}}),
    );
    assert!(!old.exists());
    assert!(fresh.exists());
    assert_eq!(wrote(&data, 5759).len(), 2);
}

#[test]
fn the_folder_of_a_process_that_is_gone_leaves_when_the_next_note_is_written() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    let call = json!({"hook_event_name":"PreToolUse","session_id":"conv-3","tool_name":"mcp__agent-hud__send_message","tool_use_id":"call-0","tool_input":{},"cwd":"/w"});
    // A hook that ran from a process of its own, as they all do: its note
    // is under that process's folder alone.
    let hook = || {
        vec![ProcessAncestor {
            pid: Some(999_999_999),
            executable: "hook".into(),
            arguments: vec![],
            bundle: None,
        }]
    };
    record_at(&data, &hook, call.clone());
    let gone = data.join("hook-channel/calls/999999999");
    assert!(gone.join("call-0.json").exists());
    // This test's process runs, and is not one the next note goes under.
    let running = data
        .join("hook-channel/calls")
        .join(std::process::id().to_string());
    crate::os::private_directory(&running).unwrap();
    fs::write(running.join("call-0.json"), "{}").unwrap();
    let others = || ancestors().into_iter().skip(1).collect();
    record_at(&data, &others, call);
    assert!(!gone.exists());
    assert!(running.join("call-0.json").exists());
    for pid in [5759, 5777] {
        assert_eq!(wrote(&data, pid).len(), 1, "pid {pid}");
    }
}
mod concurrent_calls;
#[test]
fn native_cursor_calls_need_the_mcp_server_and_matching_session() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    let mut p = json!({"conversation_id":"agent-1","session_id":"agent-1",
        "hook_event_name":"beforeMCPExecution","tool_use_id":"toolu_1",
        "tool_name":"send_message","tool_input":"{\"text\":\"ping\"}"});
    let now = SystemTime::now();
    for server in [Value::Null, json!("other"), json!("project-agent-hud")] {
        p["mcp_server_name"] = server;
        record(&data, "cursor", &p, &ancestors, now);
        assert!(wrote(&data, 5759).is_empty());
    }
    p["mcp_server_name"] = json!("user-agent-hud");
    p["session_id"] = json!("different");
    record(&data, "cursor", &p, &ancestors, now);
    assert!(wrote(&data, 5759).is_empty());
    p["session_id"] = json!("agent-1");
    record(&data, "cursor", &p, &ancestors, now);
    assert_eq!(wrote(&data, 5759)[0]["sessionId"], "cursor:agent-1");
    assert_eq!(wrote(&data, 5759)[0]["arguments"], json!({"text":"ping"}));
    p["hook_event_name"] = json!("afterMCPExecution");
    clear(&data, "cursor", &p);
    assert!(wrote(&data, 5759).is_empty());
}
