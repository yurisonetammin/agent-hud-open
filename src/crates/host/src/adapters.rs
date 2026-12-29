//! Settings actions for external adapters, merged with the older custom-agent
//! registry so manual hooks and Claude-compatible installs keep working.
use serde_json::{json, Value};

const ADAPTER_KEYS: &[&str] = &[
    "import",
    "approve",
    "enable",
    "disable",
    "test",
    "update",
    "rollback",
    "uninstall",
    "catalog",
];

/// Native transport support, independent of the current session state.
pub(crate) fn catalog(hub: &agent_hud_adapters::AdapterHub) -> Value {
    let mut catalog = hub.catalog();
    for row in catalog.as_array_mut().into_iter().flatten() {
        let Some(client) = row["agentKey"].as_str() else {
            continue;
        };
        let native = row["builtin"] == true;
        let routes = native
            .then(|| agent_hud_runtime::delivery::native_routes(client))
            .flatten();
        let caps = &mut row["capabilities"];
        if let Some(route) = routes {
            let receives = route.delivery != "none";
            caps["start"] = json!(route.start);
            caps["receive"] = json!(receives);
            caps["reply"] = json!(receives && caps["send"] == true);
            caps["delivery"] = json!(route.delivery);
            caps["idleRoute"] = json!(route.idle_route);
            caps["callNote"] = json!(route.call_note);
        } else {
            // Never borrow a built-in transport from a manifest engine name.
            // Approval to receive does not prove an idle wake mechanism.
            let managed = !native && caps["receive"] == true;
            caps["delivery"] = json!(if managed { "managed" } else { "none" });
            caps["idleRoute"] = json!(if managed { "unknown" } else { "none" });
            caps["callNote"] = json!(false);
        }
    }
    catalog
}

#[test]
fn catalog_keeps_mailbox_clients_receivable_without_a_stop_hook() {
    let root = tempfile::tempdir().unwrap();
    let hub = agent_hud_adapters::AdapterHub::open(root.path().join("data"));
    let catalog = catalog(&hub);
    for row in catalog.as_array().unwrap() {
        let caps = &row["capabilities"];
        assert_eq!(
            caps["delivery"] != "none",
            caps["receive"] == true,
            "{}",
            row["agentKey"]
        );
        if matches!(
            row["agentKey"].as_str(),
            Some("trae" | "trae-cn" | "cursor" | "workbuddy" | "zcode")
        ) {
            assert_eq!(caps["callNote"], true, "{}", row["agentKey"]);
        }
    }
    for id in ["opencode", "pi"] {
        let row = catalog
            .as_array()
            .unwrap()
            .iter()
            .find(|row| row["agentKey"] == id)
            .unwrap();
        assert_eq!(row["capabilities"]["receive"], true, "{id}");
        assert_eq!(row["capabilities"]["delivery"], "observer");
        assert_eq!(row["capabilities"]["reply"], row["capabilities"]["send"]);
    }
    let desktop = catalog
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["agentKey"] == "codex-desktop")
        .unwrap();
    assert_eq!(desktop["capabilities"]["receive"], true);
    assert_eq!(desktop["capabilities"]["reply"], true);
    assert_eq!(desktop["capabilities"]["start"], false);
    assert_eq!(desktop["capabilities"]["delivery"], "queue");
}

pub(crate) fn merge(
    mut builtin: Value,
    hub: &agent_hud_adapters::AdapterHub,
    params: &Value,
) -> Result<Value, String> {
    let adapter_action = ADAPTER_KEYS.iter().any(|key| params.get(*key).is_some());
    if adapter_action {
        if params.get("catalog").is_some() {
            return Ok(catalog(hub));
        }
        hub.settings(params).map_err(|error| error.to_string())?;
    }
    let extra = hub
        .settings(&json!({}))
        .map_err(|error| error.to_string())?;
    if let (Some(rows), Some(adapters)) = (builtin.as_array_mut(), extra.as_array()) {
        rows.extend(adapters.iter().cloned());
    }
    Ok(builtin)
}
