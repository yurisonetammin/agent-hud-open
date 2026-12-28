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
    use agent_hud_runtime::delivery::{Provider, Starts};
    let mut catalog = hub.catalog();
    for row in catalog
        .as_array_mut()
        .into_iter()
        .flatten()
        .filter(|row| row["builtin"] == true)
    {
        let Some(client) = row["agentKey"].as_str() else {
            continue;
        };
        // Codex Desktop shares the Codex thread route. It is not an
        // independent start target. Other split clients may have different
        // transports, so do not infer their capabilities from a brand.
        let (driver, start) = if let Some(provider) = Provider::parse(client) {
            (client, provider.abilities().starts == Starts::Agents)
        } else if agent_hud_runtime::brand::agent_of(client) == Provider::Codex.as_str() {
            (Provider::Codex.as_str(), false)
        } else {
            continue;
        };
        // A mailbox observer consumes the same queue without launching a
        // completion hook. Session liveness is checked by list_sessions.
        let receives = agent_hud_runtime::delivery::takes_messages_here(driver);
        row["capabilities"]["start"] = json!(start);
        row["capabilities"]["receive"] = json!(receives);
        row["capabilities"]["reply"] = json!(receives && row["capabilities"]["send"] == true);
    }
    catalog
}

#[test]
fn catalog_keeps_mailbox_clients_receivable_without_a_stop_hook() {
    let root = tempfile::tempdir().unwrap();
    let hub = agent_hud_adapters::AdapterHub::open(root.path().join("data"));
    let catalog = catalog(&hub);
    for id in ["opencode", "pi"] {
        let row = catalog
            .as_array()
            .unwrap()
            .iter()
            .find(|row| row["agentKey"] == id)
            .unwrap();
        assert_eq!(row["capabilities"]["receive"], true, "{id}");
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
