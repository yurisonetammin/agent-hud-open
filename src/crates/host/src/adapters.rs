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
        let Some(provider) = row["agentKey"].as_str().and_then(Provider::parse) else {
            continue;
        };
        row["capabilities"]["start"] = json!(provider.abilities().starts == Starts::Agents);
        let receives = !provider.uses_hook_channel()
            || agent_hud_runtime::hooks::launches_here(
                row["agentKey"].as_str().unwrap_or_default(),
            );
        row["capabilities"]["receive"] = json!(receives);
        row["capabilities"]["reply"] = json!(receives && row["capabilities"]["send"] == true);
    }
    catalog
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
