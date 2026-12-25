//! One read-only catalog of built-in clients and approved external adapters.
//! Settings, MCP listing and later Web routes read this view; they do not
//! each keep a second list of names.
use crate::registry::{Registry, Status};
use agent_hud_agents::{brand, split, ALL};
use serde::Serialize;
use serde_json::{json, Value};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityView {
    pub list: bool,
    pub send: bool,
    pub receive: bool,
    pub reply: bool,
    pub start: bool,
    pub history: bool,
    pub reason: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentView {
    pub agent_key: String,
    pub name: String,
    pub engine: String,
    pub mode: String,
    pub builtin: bool,
    pub installed: Option<bool>,
    pub capabilities: CapabilityView,
}

pub fn builtin_catalog() -> Vec<AgentView> {
    let mut rows = Vec::new();
    for agent in ALL {
        rows.push(AgentView {
            agent_key: agent.id.into(),
            name: agent.name.into(),
            engine: agent.id.into(),
            mode: "native".into(),
            builtin: true,
            installed: None,
            capabilities: CapabilityView {
                list: agent.sessions.is_some() || agent.sources.windows.value().is_some(),
                send: agent.hooks.is_some() || agent.observer.is_some() || agent.replies.is_some(),
                receive: agent.replies.is_some(),
                reply: agent.replies.is_some(),
                start: false,
                history: agent.sessions.is_some(),
                reason: None,
            },
        });
    }
    for brand in brand::ALL {
        for engine in brand.engines {
            if engine.id == brand.id {
                continue;
            }
            if rows.iter().any(|row| row.agent_key == engine.id) {
                continue;
            }
            rows.push(AgentView {
                agent_key: engine.id.into(),
                name: engine.name.into(),
                engine: engine.id.into(),
                mode: "native".into(),
                builtin: true,
                installed: None,
                capabilities: CapabilityView {
                    list: true,
                    send: true,
                    receive: false,
                    reply: false,
                    start: false,
                    history: true,
                    reason: Some("split client; native driver stays with its brand".into()),
                },
            });
        }
    }
    for clients in split::all() {
        for client in clients {
            if rows.iter().any(|row| row.agent_key == client.id) {
                continue;
            }
            rows.push(AgentView {
                agent_key: client.id.into(),
                name: client.name.into(),
                engine: client.agent.into(),
                mode: "native".into(),
                builtin: true,
                installed: None,
                capabilities: CapabilityView {
                    list: true,
                    send: true,
                    receive: false,
                    reply: false,
                    start: false,
                    history: true,
                    reason: None,
                },
            });
        }
    }
    rows
}

pub fn catalog(registry: &Registry) -> Vec<AgentView> {
    let mut rows = builtin_catalog();
    if let Ok(adapters) = registry.rows() {
        for (id, row) in adapters {
            let enabled = row.status == Status::Enabled;
            rows.push(AgentView {
                agent_key: id,
                name: row.manifest.name.clone(),
                engine: row.manifest.engine.clone(),
                mode: "managed".into(),
                builtin: false,
                installed: Some(true),
                capabilities: CapabilityView {
                    list: enabled && row.manifest.wants("list"),
                    send: enabled && row.manifest.wants("send"),
                    receive: enabled && row.manifest.wants("receive"),
                    reply: enabled && row.manifest.wants("reply"),
                    start: enabled && row.manifest.wants("start"),
                    history: enabled && row.manifest.wants("history"),
                    reason: (!enabled).then(|| format!("{:?}", row.status)),
                },
            });
        }
    }
    rows
}

pub fn catalog_json(registry: &Registry) -> Value {
    let _ = crate::schema_json();
    json!(catalog(registry))
}
