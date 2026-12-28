//! W02 transport inventory. This measures native delivery routes, not whether
//! an installation is running, trusted, or able to wake an idle conversation.
use agent_hud_agents::{split, Os, ALL};
use agent_hud_platform::delivery::takes_messages_on;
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
    ] {
        assert!(keys.contains(required), "missing inventory key: {required}");
    }
    println!("{} client keys, {both} common receive routes", keys.len());
    assert!(missing.is_empty(), "missing Windows routes: {missing:?}");
}
