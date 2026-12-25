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

pub(crate) fn merge(
    mut builtin: Value,
    hub: &agent_hud_adapters::AdapterHub,
    params: &Value,
) -> Result<Value, String> {
    let adapter_action = ADAPTER_KEYS.iter().any(|key| params.get(*key).is_some());
    if adapter_action {
        if params.get("catalog").is_some() {
            return Ok(hub.catalog());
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
