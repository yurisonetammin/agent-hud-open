use super::*;

#[test]
fn desktop_opt_in_is_conditional_and_never_substitutes_for_a_working_hook() {
    for client in ["cursor", "workbuddy", "zcode"] {
        let mut session = json!({"id":"probe","source":client,"state":"idle"});
        let snapshot = json!({"sessions":[]});
        let check = |session: &Value| {
            hook_reachable(
                client,
                (session, &snapshot),
                false,
                Some(Way::DesktopInbox),
                Language::En,
            )
        };
        assert_eq!(check(&session).0, false);
        session["hooks"] = json!({"at":chrono::Utc::now().to_rfc3339(),"state":"idle"});
        if !agent_hud_platform::hooks::launches_here(client) {
            assert_eq!(check(&session).0, false);
            continue;
        }
        let (available, reason) = check(&session);
        assert_eq!(available, Value::Null);
        assert!(reason.contains("empty editor"), "{client}: {reason}");
        session["hooks"]["state"] = json!("running");
        assert_eq!(check(&session).0, true);
    }
}

/// Where `client`'s hooks have no launch on this system yet (Kimi's and
/// Qoder's on Windows), its sessions say so instead of waiting for
/// hooks: true there, after checking that answer.
fn unsupported_here(client: &str, session: &Value, snapshot: &Value) -> bool {
    if agent_hud_platform::hooks::launches_here(client) {
        return false;
    }
    let (reachable, reason) =
        hook_reachable(client, (session, snapshot), false, None, Language::En);
    assert_eq!(reachable, json!(false));
    let system = agent_hud_platform::hooks::system_name();
    assert!(reason.contains(system), "{reason}");
    true
}

#[test]
fn a_hook_client_session_is_reachable_while_its_hooks_see_a_turn_run() {
    let now = chrono::Utc::now().to_rfc3339();
    // Live status off for display: the session reads idle and has no
    // live facts, but its hooks still say what they saw.
    let running = json!({"id":"kimi:session_a:main","source":"kimi","state":"idle","liveFacts":null,"hooks":{"at":now,"pids":[1],"state":"running"}});
    let idle = json!({"id":"kimi:session_b:main","source":"kimi","state":"idle","hooks":{"at":now,"pids":[2],"state":"idle"}});
    let unseen = json!({"id":"trae:c","source":"trae","state":"idle"});
    let snapshot = json!({"sessions":[running.clone(), idle.clone(), unseen.clone()]});
    if unsupported_here("kimi", &running, &snapshot) {
        return;
    }
    assert_eq!(
        hook_reachable("kimi", (&running, &snapshot), false, None, Language::En).0,
        json!(true)
    );
    let (reachable, reason) = hook_reachable("kimi", (&idle, &snapshot), false, None, Language::En);
    assert_eq!(reachable, Value::Null);
    assert!(reason.contains("next turn"), "{reason}");
    // Where Agent HUD drives Kimi over ACP, it opens the idle session.
    let (reachable, reason) = hook_reachable(
        "kimi",
        (&idle, &snapshot),
        false,
        Some(Way::Acp),
        Language::En,
    );
    assert_eq!(reachable, json!(true));
    assert!(reason.contains("over ACP"), "{reason}");
    let (_, reason) = hook_reachable(
        "kimi",
        (&running, &snapshot),
        false,
        Some(Way::Acp),
        Language::En,
    );
    assert!(reason.contains("current turn ends"), "{reason}");
    let (reachable, reason) =
        hook_reachable("trae", (&unseen, &snapshot), false, None, Language::En);
    assert_eq!(reachable, json!(false));
    assert!(reason.contains("TRAE Settings → Hooks"), "{reason}");
    // Another session of the same client proves its hooks run.
    let fresh = json!({"id":"kimi:session_d:main","source":"kimi","state":"idle"});
    assert_eq!(
        hook_reachable("kimi", (&fresh, &snapshot), false, None, Language::En).0,
        Value::Null
    );
}

#[test]
fn an_idle_qoder_session_is_reachable_while_a_rewake_hook_waits_in_it() {
    let now = chrono::Utc::now().to_rfc3339();
    let idle = json!({"id":"q1","source":"qoder","state":"idle","hooks":{"at":now,"state":"idle"}});
    let snapshot = json!({"sessions":[idle.clone()]});
    let (reachable, reason) = hook_reachable("qoder", (&idle, &snapshot), true, None, Language::En);
    assert_eq!(reachable, json!(true));
    assert!(reason.contains("at once"), "{reason}");
    if unsupported_here("qoder", &idle, &snapshot) {
        return;
    }
    // No waiter: it says why, and waits for the session's next turn.
    let (reachable, reason) =
        hook_reachable("qoder", (&idle, &snapshot), false, None, Language::En);
    assert_eq!(reachable, Value::Null);
    assert!(reason.contains("interactive"), "{reason}");
    assert!(reason.contains("next turn"), "{reason}");
}

#[test]
fn list_sessions_capabilities_and_client_features_agree_on_hook_clients() {
    let root = std::env::temp_dir().join(format!(
        "agent-hud-listing-{}",
        uuid::Uuid::new_v4().simple()
    ));
    let clients = agent_hud_platform::delivery::LocalClients::new(
        agent_hud_platform::delivery::LocalClientPaths {
            claude_channel: root.join("claude"),
            codex_data: root.join("codex"),
            receipts: root.join("receipts"),
        },
        Vec::new(),
    )
    .unwrap();
    let capabilities = clients.capabilities();
    let features = agent_hud_platform::client_features::client_features();
    let now = chrono::Utc::now().to_rfc3339();
    for id in [
        "cursor",
        "trae",
        "trae-cn",
        "workbuddy",
        "codebuddy",
        "zcode",
        "qoder",
        "qoder-cn",
        "qoder-work",
        "kimi",
    ] {
        let provider = Provider::parse(id).unwrap();
        let launches = agent_hud_platform::hooks::launches_here(id);
        let cap = capabilities
            .iter()
            .find(|cap| cap.provider == provider)
            .unwrap();
        // A provider's capability speaks for its own client only: CodeBuddy
        // shares WorkBuddy's provider but does not yet launch its hooks on
        // Windows, and a provider's one answer cannot say both.
        if id == provider.as_str() {
            assert_eq!(cap.supported, launches, "{id} capability");
        }
        assert_eq!(
            features[id].contains(&"talk".to_owned()),
            launches,
            "{id} client_features"
        );
        let running = json!({
            "id": format!("{id}:s1"),
            "source": id,
            "state": "running",
            "hooks": {"at": now, "state": "running"},
        });
        let snapshot = json!({"sessions": [running.clone()]});
        let (reachable, _) = hook_reachable(id, (&running, &snapshot), false, None, Language::En);
        assert_eq!(reachable, json!(launches), "{id} hook_reachable");
    }
    let _ = std::fs::remove_dir_all(&root);
}
