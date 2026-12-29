//! Import, refuse, enable, send, reply, crash and uninstall an adapter.
use agent_hud_adapters::{AdapterHub, Code, Manifest, Registry, SCHEMA};
use serde_json::json;
use std::fs;
use std::path::PathBuf;

fn demo_exe() -> PathBuf {
    PathBuf::from(env!("CARGO_BIN_EXE_agent-hud-adapter-demo"))
}

fn write_manifest(dir: &std::path::Path, id: &str, exe: &std::path::Path) -> PathBuf {
    let path = dir.join("manifest.json");
    let body = json!({
        "schema": SCHEMA,
        "id": id,
        "name": "Demo",
        "version": "1.0.0",
        "protocol": {"min": 1, "max": 1},
        "provider": "local",
        "systems": ["windows", "macos", "linux"],
        "engine": "demo",
        "executable": exe,
        "args": [],
        "capabilities": ["list", "history", "start", "send", "receive", "reply", "cancel"],
        "permissions": ["sessions", "messages", "history", "start"]
    });
    fs::write(&path, serde_json::to_vec_pretty(&body).unwrap()).unwrap();
    path
}

#[test]
fn import_does_not_run_and_duplicate_or_builtin_ids_are_refused() {
    let root = tempfile::tempdir().unwrap();
    let registry = Registry::new(root.path().join("data"));
    let manifest = write_manifest(root.path(), "custom-demo", &demo_exe());
    let row = registry.import(&manifest).unwrap();
    assert_eq!(row.manifest.id, "custom-demo");
    assert!(registry.import(&manifest).unwrap_err().code == Code::DuplicateId);

    let builtin = root.path().join("builtin.json");
    let mut value: serde_json::Value =
        serde_json::from_slice(&fs::read(&manifest).unwrap()).unwrap();
    value["id"] = json!("codex");
    fs::write(&builtin, serde_json::to_vec(&value).unwrap()).unwrap();
    assert_eq!(
        registry.import(&builtin).unwrap_err().code,
        Code::ReservedId
    );
}

#[test]
fn enable_without_approval_is_refused_and_demo_round_trips() {
    let root = tempfile::tempdir().unwrap();
    let data = root.path().join("data");
    let hub = AdapterHub::open(&data);
    let manifest = write_manifest(root.path(), "custom-demo", &demo_exe());
    hub.settings(&json!({"import": manifest})).unwrap();
    let check_catalog = |enabled: bool| {
        let catalog = hub.catalog();
        let mut matches = catalog
            .as_array()
            .unwrap()
            .iter()
            .filter(|row| row["agentKey"] == "custom-demo");
        let row = matches.next().unwrap();
        assert!(matches.next().is_none());
        assert_eq!(row["builtin"], false);
        for feature in ["list", "history", "start", "send", "receive", "reply"] {
            assert_eq!(row["capabilities"][feature], enabled, "{feature}");
        }
    };
    check_catalog(false);
    let err = hub.enable("custom-demo").unwrap_err();
    assert_eq!(err.code, Code::Unapproved);

    hub.settings(&json!({"approve": "custom-demo"})).unwrap();
    check_catalog(false);
    hub.settings(&json!({"enable": "custom-demo"})).unwrap();
    check_catalog(true);
    assert!(hub.owns("custom-demo"));
    let sessions = hub.sessions();
    assert_eq!(sessions[0]["id"], "demo-1");
    assert_eq!(sessions[0]["source"], "custom-demo");

    let sent = hub.send("custom-demo", "demo-1", "req-1", "hello", "m-1", None, true);
    assert_eq!(sent.state, "queued");
    let inbound = hub.take_inbound();
    assert_eq!(inbound.len(), 1);
    assert_eq!(inbound[0].from_session, "demo-1");
    assert_eq!(inbound[0].reply_to.as_deref(), Some("m-1"));
    assert_eq!(inbound[0].text, "demo-reply");

    let started = hub.start("custom-demo", "req-start", "first", "");
    assert_eq!(started.state, "started");
    assert!(started.session_id.is_some());

    hub.disable("custom-demo").unwrap();
    check_catalog(false);
    hub.settings(&json!({"uninstall": "custom-demo"})).unwrap();
    assert!(hub
        .catalog()
        .as_array()
        .unwrap()
        .iter()
        .all(|row| row["agentKey"] != "custom-demo"));
    assert!(!hub.owns("custom-demo"));
    assert!(hub.sessions().is_empty());
}

#[test]
fn a_restarted_hub_restores_an_enabled_adapter_process() {
    let root = tempfile::tempdir().unwrap();
    let data = root.path().join("data");
    let manifest = write_manifest(root.path(), "custom-demo", &demo_exe());
    {
        let hub = AdapterHub::open(&data);
        hub.settings(&json!({"import": manifest})).unwrap();
        hub.settings(&json!({"approve": "custom-demo"})).unwrap();
        hub.settings(&json!({"enable": "custom-demo"})).unwrap();
        assert!(hub.owns("custom-demo"));
        hub.shutdown();
        assert_eq!(
            hub.registry().get("custom-demo").unwrap().status,
            agent_hud_adapters::Status::Enabled
        );
    }
    let hub = AdapterHub::open(&data);
    assert!(hub.owns("custom-demo"));
    assert_eq!(hub.sessions()[0]["id"], "demo-1");
    hub.shutdown();
}

#[test]
fn incompatible_handshake_and_missing_executable_fail_closed() {
    let root = tempfile::tempdir().unwrap();
    let registry = Registry::new(root.path().join("data"));
    let missing = root.path().join("missing.json");
    fs::write(
        &missing,
        serde_json::to_vec(&json!({
            "schema": SCHEMA,
            "id": "custom-missing",
            "name": "Missing",
            "version": "1.0.0",
            "protocol": {"min": 1, "max": 1},
            "systems": ["windows"],
            "executable": root.path().join("no-such-adapter.exe"),
            "capabilities": ["list"],
            "permissions": ["sessions"]
        }))
        .unwrap(),
    )
    .unwrap();
    assert_eq!(
        registry.import(&missing).unwrap_err().code,
        Code::InvalidManifest
    );

    let parsed = Manifest::parse(
        &fs::read(write_manifest(root.path(), "custom-demo", &demo_exe())).unwrap(),
    )
    .unwrap();
    parsed.validate().unwrap();
}

#[test]
fn hung_or_crashing_adapter_is_isolated() {
    let root = tempfile::tempdir().unwrap();
    let hang = root.path().join("not-an-adapter.bin");
    fs::write(&hang, b"this is not an adapter executable").unwrap();
    let hub = AdapterHub::open(root.path().join("data"));
    let manifest = write_manifest(root.path(), "custom-hang", &hang);
    hub.settings(&json!({"import": manifest})).unwrap();
    hub.settings(&json!({"approve": "custom-hang"})).unwrap();
    let error = hub.enable("custom-hang").unwrap_err();
    assert!(
        matches!(
            error.code,
            Code::Timeout | Code::Crashed | Code::Protocol | Code::Io
        ),
        "{error}"
    );
    assert!(!hub.owns("custom-hang"));
}

#[test]
fn generated_node_adapter_round_trips_and_restarts_in_a_clean_directory() {
    let root = tempfile::tempdir().unwrap();
    let folder = root.path().join("示例 adapter's folder");
    let generate = || {
        std::process::Command::new("node")
            .arg(
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../tooling/scaffold-adapter.mjs"),
            )
            .arg("custom-clean")
            .arg(&folder)
            .output()
            .unwrap()
    };
    let result = generate();
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    assert!(!generate().status.success());
    let data = root.path().join("data");
    let hub = AdapterHub::open(&data);
    let id = "custom-clean";
    hub.settings(&json!({"import":folder.join("manifest.json")}))
        .unwrap();
    assert!(hub.settings(&json!({"test":id})).is_err());
    hub.settings(&json!({"approve":id})).unwrap();
    hub.settings(&json!({"test":id})).unwrap();
    assert!(!hub.owns(id));
    hub.enable(id).unwrap();
    assert_eq!(hub.start_clients(), vec![id]);
    assert_eq!(hub.sessions()[0]["id"], "custom-clean-1");
    let send = || hub.send(id, "custom-clean-1", "req", "hello", "m-1", None, true);
    assert_eq!(send().state, "queued");
    assert_eq!(send().state, "queued");
    let replies = hub.take_inbound();
    assert_eq!(replies.len(), 1);
    let updates = hub.take_updates(id);
    assert_eq!(updates.len(), 1);
    assert_eq!(updates[0].event, "message");
    assert_eq!(updates[0].params["requestId"], "req");
    assert!(hub.take_updates(id).is_empty());
    assert_eq!(replies[0].reply_to.as_deref(), Some("m-1"));
    assert_eq!(
        hub.call(id, "history", json!({"sessionId":"custom-clean-1"}))
            .unwrap()["messages"][0]["text"],
        "hello"
    );
    assert_eq!(
        hub.call(id, "receipt", json!({"requestId":"req"})).unwrap()["state"],
        "queued"
    );
    assert_eq!(hub.start(id, "req-start", "hello", "").state, "started");
    // An identical request can read its old result. Conflicting requests
    // cannot borrow a queued or cancelled receipt, even in another session.
    assert_eq!(send().state, "queued");
    assert_eq!(hub.start(id, "req", "hello", "").state, "refused");
    for (target, text, message) in [
        ("custom-clean-2", "hello", "m-1"),
        ("custom-clean-1", "changed", "m-1"),
        ("custom-clean-1", "hello", "m-2"),
    ] {
        assert_eq!(
            hub.send(id, target, "req", text, message, None, true).state,
            "refused"
        );
    }
    assert!(hub.take_inbound().is_empty());
    assert!(hub.take_updates(id).is_empty());
    assert_eq!(hub.sessions().len(), 2);
    assert_eq!(
        hub.call(id, "cancel", json!({"requestId":"req"})).unwrap()["state"],
        "cancelled"
    );
    assert_eq!(send().state, "refused");
    assert!(hub.take_inbound().is_empty());
    hub.shutdown();
    let restored = AdapterHub::open(&data);
    assert_eq!(restored.sessions()[0]["id"], "custom-clean-1");
    restored.settings(&json!({"uninstall":id})).unwrap();
    assert!(restored.start_clients().is_empty());
}

#[test]
fn updates_restore_original_paths_revoke_permissions_and_drop_pending_events() {
    let root = tempfile::tempdir().unwrap();
    let id = "custom-update";
    let hub = AdapterHub::open(root.path().join("data"));
    let first = write_manifest(root.path(), id, &demo_exe());
    let old = hub.registry().import(&first).unwrap();
    hub.settings(&json!({"approve":id, "permissions":["sessions"]}))
        .unwrap();
    hub.enable(id).unwrap();
    assert!(hub.start_clients().is_empty());
    assert_eq!(hub.start(id, "test", "hi", "").state, "refused");
    assert_eq!(
        hub.send(id, "custom-update-1", "req", "hi", "m-2", None, true)
            .state,
        "refused"
    );
    assert!(hub
        .settings(&json!({"update":id,"path":"does-not-exist"}))
        .is_err());
    assert!(hub.owns(id));
    hub.disable(id).unwrap();
    hub.settings(&json!({"approve":id})).unwrap();
    hub.enable(id).unwrap();
    assert_eq!(
        hub.send(id, "custom-update-1", "req", "hi", "m-2", None, true)
            .state,
        "queued"
    );
    let next = root.path().join("v2");
    fs::create_dir(&next).unwrap();
    let exe = next.join("new.exe");
    fs::write(&exe, b"never run").unwrap();
    let second = write_manifest(&next, id, &exe);
    hub.settings(&json!({"update":id,"path":second})).unwrap();
    assert!(hub.take_inbound().is_empty());
    assert_eq!(hub.enable(id).unwrap_err().code, Code::Unapproved);
    hub.settings(&json!({"rollback":id})).unwrap();
    let row = hub.registry().get(id).unwrap();
    assert_eq!(row.executable, old.executable);
    assert_eq!(row.manifest_path, old.manifest_path);
    assert_eq!(row.manifest, old.manifest);
    assert_eq!(hub.enable(id).unwrap_err().code, Code::Unapproved);
    hub.settings(&json!({"approve":id})).unwrap();
    hub.enable(id).unwrap();
    assert_eq!(hub.sessions()[0]["id"], "custom-update-1");
}

#[test]
fn rust_adapters_keep_receipts_bound_to_the_operation_and_session() {
    let root = tempfile::tempdir().unwrap();
    let hub = AdapterHub::open(root.path().join("data"));
    for id in ["custom-east", "custom-west"] {
        let dir = root.path().join(id);
        fs::create_dir(&dir).unwrap();
        let manifest = write_manifest(&dir, id, &demo_exe());
        hub.settings(&json!({"import":manifest})).unwrap();
        hub.settings(&json!({"approve":id})).unwrap();
        hub.enable(id).unwrap();
        let first = format!("{id}-1");
        let next = format!("{id}-2");
        let start = || hub.start(id, "start", "task", "");
        assert_eq!(start().session_id, Some(next.clone()));
        assert_eq!(start().session_id, Some(next.clone()));
        assert_eq!(hub.start(id, "start", "other", "").state, "refused");
        assert_eq!(hub.start(id, " ", "task", "").state, "refused");
        let send = |to, text| hub.send(id, to, "req", text, "m-1", None, true).state;
        assert_eq!(send(&first, "ping"), "queued");
        assert_eq!(send(&first, "ping"), "queued");
        assert_eq!(send(&next, "ping"), "refused");
        assert_eq!(send(&first, "different"), "refused");
        assert_eq!(hub.start(id, "req", "ping", "").state, "refused");
        let replies = hub.take_inbound();
        assert_eq!(replies.len(), 1);
        assert_eq!(replies[0].from_session, first);
        assert_eq!(replies[0].adapter_id, id);
        assert_eq!(replies[0].reply_to.as_deref(), Some("m-1"));
        hub.call(id, "cancel", json!({"requestId":"req"})).unwrap();
        assert_eq!(send(&first, "ping"), "refused");
        assert!(hub.take_inbound().is_empty());
    }
    assert_eq!(hub.sessions().len(), 4);
    assert_eq!(hub.reachable("custom-east", "custom-west-1").0, false);
}

#[test]
fn two_scaffolds_route_explicit_replies_and_uninstall_independently() {
    let root = tempfile::tempdir().unwrap();
    let hub = AdapterHub::open(root.path().join("data"));
    for id in ["custom-ping", "custom-pong"] {
        let folder = root.path().join(id);
        let status = std::process::Command::new("node")
            .arg(
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../tooling/scaffold-adapter.mjs"),
            )
            .arg(id)
            .arg(&folder)
            .status()
            .unwrap();
        assert!(status.success());
        hub.settings(&json!({"import":folder.join("manifest.json")}))
            .unwrap();
        assert!(hub.enable(id).is_err());
        hub.settings(&json!({"approve":id})).unwrap();
        hub.enable(id).unwrap();
    }
    assert_eq!(hub.sessions().len(), 2);
    for (to, from, request, response) in [
        ("custom-ping", "custom-pong", "req1", "reply1"),
        ("custom-pong", "custom-ping", "req2", "reply2"),
    ] {
        let target = format!("{to}-1");
        let origin = format!("{from}-1");
        assert_eq!(hub.reachable(from, &target).0, false);
        assert_eq!(hub.reachable(to, &target).0, true);
        for _ in 0..2 {
            assert_eq!(
                hub.send(to, &target, request, "hello", request, None, true)
                    .state,
                "queued"
            );
        }
        let replies = hub.take_inbound();
        assert_eq!(replies.len(), 1);
        let reply = &replies[0];
        assert_eq!(reply.adapter_id, to);
        assert_eq!(reply.from_session, target);
        assert_eq!(reply.reply_to.as_deref(), Some(request));
        assert_eq!(
            hub.send(
                from,
                &origin,
                response,
                &reply.text,
                response,
                Some(request),
                false
            )
            .state,
            "queued"
        );
        assert!(hub.take_inbound().is_empty());
        let history = hub
            .call(from, "history", json!({"sessionId": origin}))
            .unwrap();
        assert_eq!(
            history["messages"].as_array().unwrap().last().unwrap()["text"],
            "demo-reply"
        );
    }
    hub.disable("custom-ping").unwrap();
    assert_eq!(hub.reachable("custom-ping", "custom-ping-1").0, false);
    assert_eq!(hub.sessions().len(), 1);
    for id in ["custom-ping", "custom-pong"] {
        hub.settings(&json!({"uninstall":id})).unwrap();
    }
    assert!(hub.sessions().is_empty());
    assert!(hub.start_clients().is_empty());
}
