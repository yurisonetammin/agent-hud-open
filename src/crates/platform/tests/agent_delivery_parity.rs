//! W02 transport inventory. This measures native delivery routes, not whether
//! an installation is running, trusted, or able to wake an idle conversation.
use agent_hud_agents::{split, Os, ALL};
use agent_hud_platform::delivery::{native_routes_on, takes_messages_on};
use std::collections::BTreeSet;

#[test]
fn windows_keeps_the_macos_agent_delivery_routes() {
    let mut keys = BTreeSet::new();
    let mut missing = Vec::new();
    let mut both = 0;
    for agent in ALL {
        if agent.id == "antigravity" {
            continue;
        }
        for key in split::ids(agent.id) {
            assert!(keys.insert(key), "duplicate client: {key}");
            // Codex Desktop uses the same native thread route as Codex.
            // A split desktop client in general need not share its CLI.
            let route = if agent.id == "codex" { agent.id } else { key };
            let mac = takes_messages_on(route, Os::MacOs);
            let win = takes_messages_on(route, Os::Windows);
            let mac_row = native_routes_on(key, Os::MacOs);
            let win_row = native_routes_on(key, Os::Windows);
            assert_eq!(mac, mac_row.is_some_and(|r| r.delivery != "none"), "{key}");
            assert_eq!(win, win_row.is_some_and(|r| r.delivery != "none"), "{key}");
            if let (Some(m), Some(w)) = (mac_row, win_row) {
                if mac {
                    assert_eq!(m.delivery, w.delivery, "{key}");
                    assert_eq!(m.idle_route, w.idle_route, "{key}");
                }
                assert!(!m.call_note || w.call_note, "missing call identity: {key}");
            }
            println!("{key} mac={mac} windows={win}");
            if mac && !win {
                missing.push(key);
            }
            both += usize::from(mac && win);
        }
    }
    for required in [
        "cursor",
        "codex",
        "codex-desktop",
        "zcode",
        "workbuddy",
        "opencode",
        "trae",
        "trae-cn",
    ] {
        assert!(keys.contains(required), "missing inventory key: {required}");
    }
    println!("{} client keys, {both} common receive routes", keys.len());
    assert!(missing.is_empty(), "missing Windows routes: {missing:?}");
}
