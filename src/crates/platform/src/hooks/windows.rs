use super::{Wake, PAYLOAD_LIMIT};
use agent_hud_core::requests::Requests;
use serde_json::{json, Value};
use std::{
    path::Path,
    sync::{atomic::Ordering, Arc},
    time::Duration,
};
pub(super) struct Server(crate::os::pipe::Server);
impl Server {
    pub fn start(
        data: &Path,
        requests: Requests,
        wake: Wake,
        reminders: super::reminders::Reminders,
    ) -> Result<Self, String> {
        let folder = data.to_path_buf();
        let handler = Arc::new(
            move |message: Value, active: &std::sync::atomic::AtomicBool, peer: Option<u32>| {
                let (Some(source), Some(flag), Some(payload)) = (
                    message["source"].as_str(),
                    message["flag"].as_str(),
                    message.get("payload"),
                ) else {
                    return None;
                };
                if !active.load(Ordering::Acquire) {
                    return None;
                }
                if flag == "--call-note-hook" {
                    if !matches!(source, "trae" | "trae-cn") {
                        return None;
                    }
                    let pid = peer?;
                    let session = payload["session_id"].as_str()?;
                    if super::switches::turned_off(
                        &folder,
                        (source, session),
                        crate::os::home_dir().ok().as_deref(),
                        &std::env::vars().collect(),
                    ) {
                        return None;
                    }
                    let handled = match payload["hook_event_name"].as_str()? {
                        "PreToolUse" => super::call_note::record(
                            &folder,
                            source,
                            payload,
                            &|| crate::os::parents_of(pid),
                            std::time::SystemTime::now(),
                        ),
                        "PostToolUse" => {
                            super::call_note::clear(&folder, source, payload);
                            true
                        }
                        _ => false,
                    };
                    return Some(json!({"callNote":handled}));
                }
                if flag == "hook" {
                    if super::custom::receive(&folder, source, payload, &reminders) {
                        wake();
                    }
                    return Some(json!({}));
                }
                if flag != "--permission-hook" {
                    // The event of a callback that could not write it (`entry`).
                    let mut response = json!({});
                    if let Some(event) = super::handed_event(source, payload) {
                        let _ = super::record_event(&folder, &event);
                        if let Some(claimed) = super::completion::claim_prompt(&folder, &event) {
                            response = claimed;
                        }
                    }
                    reminders.record(source, flag, payload);
                    wake();
                    return Some(response);
                }
                let waiting = || active.load(Ordering::Acquire);
                // An app that is going away says nothing: the hook then hands
                // the request to the next app (`held`). A live app that leaves
                // it to the client says so.
                super::wait_for_answer(
                    &folder, &requests, &reminders, source, flag, payload, waiting,
                )
                .or_else(|| waiting().then(super::held::no_answer))
            },
        );
        crate::os::pipe::Server::start(data, "hooks", PAYLOAD_LIMIT, PAYLOAD_LIMIT, handler)
            .map(Self)
    }
    pub fn is_listening(&self) -> bool {
        self.0.is_listening()
    }
}
// A Stop can consume a queued item. Once connected, never claim a second
// item locally, even if the reply was lost while the desktop was closing.
pub(super) fn relay_trae(data: &Path, source: &str, flag: &str, payload: &Value) -> Option<Value> {
    let mut connected = false;
    let reply = crate::os::pipe::request_tracking(
        data,
        "hooks",
        &json!({"source":source,"flag":flag,"payload":payload}),
        (PAYLOAD_LIMIT, PAYLOAD_LIMIT),
        Duration::from_secs(3),
        || false,
        &mut connected,
    );
    connected.then(|| reply.ok().flatten().unwrap_or_else(|| json!({})))
}

// A sandboxed TRAE Agent can report to the running HUD even when its
// hooks cannot write the private calls directory. Older HUDs return {}.
pub(super) fn hand_over_note(data: &Path, source: &str, payload: &Value) -> bool {
    matches!(source, "trae" | "trae-cn")
        && send(data, source, "--call-note-hook", payload)
            .is_ok_and(|answer| answer.is_some_and(|v| v["callNote"] == true))
}

/// A report to the app, and its reply. A permission request goes through
/// `exchange` (`held::ask_app`), which can wait for the next app.
pub(super) fn send(
    data: &Path,
    source: &str,
    flag: &str,
    payload: &Value,
) -> Result<Option<Value>, String> {
    if flag == "--permission-hook" {
        return Ok(super::held::ask_app(data, source, flag, payload));
    }
    crate::os::pipe::request(
        data,
        "hooks",
        &json!({"source":source,"flag":flag,"payload":payload}),
        PAYLOAD_LIMIT,
        PAYLOAD_LIMIT,
        Duration::from_secs(3),
        || false,
    )
}

/// One permission request handed to the app, and how the app answered it.
/// An error means no app took it.
pub(super) fn exchange(
    data: &Path,
    source: &str,
    flag: &str,
    payload: &Value,
    settled: &mut dyn FnMut() -> bool,
) -> Result<super::held::Exchange, String> {
    use super::held::Exchange;
    let limit = Duration::from_secs(86405);
    let started = std::time::Instant::now();
    let mut settled_here = false;
    let response = crate::os::pipe::request(
        data,
        "hooks",
        &json!({"source":source,"flag":flag,"payload":payload}),
        PAYLOAD_LIMIT,
        PAYLOAD_LIMIT,
        limit,
        || {
            settled_here = settled();
            settled_here
        },
    )?;
    Ok(match response {
        Some(response) => super::held::reply(response),
        // Settled in the client's window, or past the deadline.
        None if settled_here || started.elapsed() >= limit => Exchange::Nothing,
        // The pipe closed with nothing: the app went away.
        None => Exchange::Gone,
    })
}

#[cfg(test)]
#[path = "held_transport_tests.rs"]
mod held_tests;

#[test]
fn trae_stop_relay_claims_only_the_addressed_inbox_once() {
    use crate::delivery::{
        LocalClientPaths, LocalClients, Operation, PromptForm, Provider, SendRequest, SessionTarget,
    };
    let root = tempfile::tempdir().unwrap();
    let data = root.path().join("data");
    let server = Server::start(
        &data,
        Requests::default(),
        Arc::new(|| {}),
        super::reminders::Reminders::default(),
    )
    .unwrap();
    let clients = LocalClients::new(
        LocalClientPaths {
            claude_channel: data.join("claude-channel"),
            codex_data: data.join("codex"),
            receipts: data.join("receipts"),
        },
        vec![SessionTarget {
            provider: Provider::Trae,
            session_id: "trae-cn:test1".into(),
            thread_id: None,
            parent_id: None,
        }],
    )
    .unwrap()
    .recording_deliveries(Some(data.clone()));
    clients
        .send(SendRequest {
            provider: Provider::Trae,
            session_id: "trae-cn:test1".into(),
            request_id: "m-test".into(),
            text: "test body".into(),
            form: PromptForm::Own,
            operation: Operation::Enqueue,
            expected_turn_id: None,
            model: None,
            images: Vec::new(),
            permission: None,
            reasoning_effort: None,
        })
        .unwrap();
    let stop = |id: &str| {
        let args = [
            "agent-hud".to_owned(),
            "--completion-hook".to_owned(),
            "trae-cn".to_owned(),
        ];
        let input = serde_json::to_vec(
            &json!({"session_id":id,"hook_event_name":"Stop","cwd":"/w","workspace_roots":["/w"]}),
        )
        .unwrap();
        let mut out = Vec::new();
        assert_eq!(
            super::handle_with_io(&args, &data, &mut input.as_slice(), &mut out),
            Some(0)
        );
        serde_json::from_slice::<Value>(&out).unwrap()
    };
    assert!(server.is_listening());
    assert!(stop("test2")["reason"].is_null());
    assert_eq!(stop("test1")["reason"], "test body");
    assert!(stop("test1")["reason"].is_null());
}

#[test]
fn trae_call_notes_use_the_pipe_clients_real_parent_and_clear_after_the_call() {
    let root = tempfile::tempdir().unwrap();
    let data = root.path().join("data");
    let _server = Server::start(
        &data,
        Requests::default(),
        Arc::new(|| {}),
        super::reminders::Reminders::default(),
    )
    .unwrap();
    let parent = crate::os::parent_processes()[0].pid.unwrap();
    let args = json!({"to":"codex:sample","text":"example"});
    let mut payload = json!({
        "tool_name":"mcp__mcp_agent-hud__send_message","tool_use_id":"call_one",
        "hook_event_name":"PreToolUse","session_id":"session1",
        "tool_input":{"args":args},"pid":1,"parents":[1]
    });
    let report = |payload: &serde_json::Value| {
        send(&data, "trae-cn", "--call-note-hook", payload)
            .unwrap()
            .unwrap()["callNote"]
            == true
    };
    let caller = |pid| {
        crate::hooks::mailbox::caller(
            &data,
            pid,
            "send_message",
            &args,
            std::time::SystemTime::now(),
        )
    };
    assert!(report(&payload));
    assert_eq!(caller(parent).as_deref(), Some("trae-cn:session1"));
    assert_eq!(caller(1), None);
    payload["hook_event_name"] = json!("PostToolUse");
    assert!(report(&payload));
    assert_eq!(caller(parent), None);
    payload["hook_event_name"] = json!("PreToolUse");
    payload["tool_name"] = json!("mcp__other__send_message");
    assert!(!report(&payload));
    assert_eq!(caller(parent), None);
}
