//! Owns imported adapters: import without running, enable after approval,
//! list sessions, send, start, and collect inbound delegations.
use crate::catalog;
use crate::error::{AdapterError, Code};
use crate::ids::is_custom_id;
use crate::registry::{Registry, Status};
use crate::runtime::{private_dir, LocalDemo, Process};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

#[derive(Clone, Debug)]
pub struct SendOutcome {
    pub state: String,
    pub reason: Option<String>,
}

#[derive(Clone, Debug)]
pub struct StartOutcome {
    pub state: String,
    pub session_id: Option<String>,
    pub reason: Option<String>,
}

#[derive(Clone, Debug)]
pub struct Delegate {
    pub adapter_id: String,
    pub from_session: String,
    pub to: Option<String>,
    pub text: String,
    pub reply_to: Option<String>,
}

enum Live {
    Process(Process),
    Local(LocalDemo),
}

pub struct AdapterHub {
    registry: Registry,
    live: Mutex<BTreeMap<String, Live>>,
    inbound: Mutex<Vec<Delegate>>,
}

impl AdapterHub {
    pub fn open(data: impl Into<PathBuf>) -> Arc<Self> {
        let hub = Arc::new(Self {
            registry: Registry::new(data),
            live: Mutex::new(BTreeMap::new()),
            inbound: Mutex::new(Vec::new()),
        });
        hub.restore_enabled();
        hub
    }

    /// Starts adapters the registry still marks enabled, after a HUD restart.
    pub fn restore_enabled(&self) {
        let ids: Vec<String> = self
            .registry
            .rows()
            .unwrap_or_default()
            .into_iter()
            .filter(|(_, row)| row.status == Status::Enabled)
            .map(|(id, _)| id)
            .collect();
        for id in ids {
            let _ = self.enable(&id);
        }
    }

    pub fn registry(&self) -> &Registry {
        &self.registry
    }

    pub fn owns(&self, client: &str) -> bool {
        is_custom_id(client)
            && self
                .registry
                .get(client)
                .is_ok_and(|row| row.status == Status::Enabled)
    }

    pub fn settings(&self, params: &Value) -> Result<Value, AdapterError> {
        if let Some(path) = params["import"].as_str() {
            self.registry.import(Path::new(path))?;
        } else if let Some(id) = params["approve"].as_str() {
            let permissions = params["permissions"]
                .as_array()
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_owned)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_else(|| {
                    self.registry
                        .get(id)
                        .map(|row| row.manifest.permissions)
                        .unwrap_or_default()
                });
            self.registry.approve(id, &permissions)?;
        } else if let Some(id) = params["enable"].as_str() {
            self.enable(id)?;
        } else if let Some(id) = params["disable"].as_str() {
            self.disable(id)?;
        } else if let Some(id) = params["test"].as_str() {
            return self.probe(id);
        } else if let Some(id) = params["update"].as_str() {
            let path = params["path"].as_str().ok_or_else(|| {
                AdapterError::new(Code::InvalidManifest, "update needs a manifest path")
            })?;
            self.disable(id).ok();
            self.registry.replace_manifest(id, Path::new(path))?;
        } else if let Some(id) = params["rollback"].as_str() {
            self.disable(id).ok();
            self.registry.rollback(id)?;
        } else if let Some(id) = params["uninstall"].as_str() {
            self.disable(id).ok();
            self.registry.remove(id)?;
        }
        self.registry.settings_rows()
    }

    pub fn enable(&self, id: &str) -> Result<(), AdapterError> {
        let row = self.registry.get(id)?;
        if row.approved_permissions.is_empty() && row.status != Status::Approved {
            return Err(AdapterError::new(
                Code::Unapproved,
                "approve the adapter before enabling it",
            ));
        }
        let token = uuid::Uuid::new_v4().simple().to_string();
        let data = private_dir(self.registry.data_dir(), id);
        match Process::start(&row.manifest, &row.executable, &data, &token) {
            Ok(process) => {
                self.live
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .insert(id.into(), Live::Process(process));
                self.registry.mark(id, Status::Enabled, None)?;
                Ok(())
            }
            Err(error) => {
                self.registry
                    .mark(id, Status::Failed, Some(error.to_string()))?;
                Err(error)
            }
        }
    }

    /// Starts an in-process demo, for tests that do not spawn a binary.
    pub fn enable_local(&self, id: &str) -> Result<(), AdapterError> {
        let permissions = self.registry.get(id)?.manifest.permissions;
        self.registry.approve(id, &permissions)?;
        self.live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(id.into(), Live::Local(LocalDemo::new(id)));
        self.registry.mark(id, Status::Enabled, None)?;
        Ok(())
    }

    pub fn disable(&self, id: &str) -> Result<(), AdapterError> {
        if let Some(live) = self
            .live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(id)
        {
            if let Live::Process(mut process) = live {
                process.stop();
            }
        }
        if self.registry.get(id).is_ok() {
            self.registry.mark(id, Status::Disabled, None)?;
        }
        Ok(())
    }

    pub fn sessions(&self) -> Vec<Value> {
        let ids: Vec<String> = self
            .registry
            .rows()
            .unwrap_or_default()
            .into_iter()
            .filter(|(_, row)| row.status == Status::Enabled)
            .map(|(id, _)| id)
            .collect();
        let mut sessions = Vec::new();
        for id in ids {
            if let Ok(result) = self.call(&id, "listSessions", json!({})) {
                for session in result["sessions"].as_array().into_iter().flatten() {
                    sessions.push(json!({
                        "id": session["id"],
                        "source": id,
                        "title": session["title"],
                        "cwd": session["cwd"],
                        "state": session["state"],
                        "parentId": session["parentId"],
                        "updatedAt": session["updatedAt"],
                    }));
                }
            }
        }
        sessions
    }

    pub fn reachable(&self, client: &str, session: &str) -> (Value, String) {
        if !self.owns(client) {
            return (json!(false), format!("{client} is not an enabled adapter"));
        }
        match self.call(client, "listSessions", json!({})) {
            Ok(result) => {
                let found = result["sessions"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .any(|row| row["id"] == session);
                if found {
                    (json!(true), format!("{client} is ready"))
                } else {
                    (json!(false), format!("{session} is not listed by {client}"))
                }
            }
            Err(error) => (json!(false), error.to_string()),
        }
    }

    pub fn send(
        &self,
        client: &str,
        session: &str,
        request_id: &str,
        text: &str,
        message_id: &str,
        reply_to: Option<&str>,
        require_reply: bool,
    ) -> SendOutcome {
        if !self.owns(client) {
            return SendOutcome {
                state: "refused".into(),
                reason: Some(format!("{client} is not enabled")),
            };
        }
        match self.call(
            client,
            "send",
            json!({
                "sessionId": session,
                "requestId": request_id,
                "text": text,
                "messageId": message_id,
                "replyTo": reply_to,
                "requireReply": require_reply,
            }),
        ) {
            Ok(result) => {
                self.collect(client);
                SendOutcome {
                    state: result["state"].as_str().unwrap_or("queued").into(),
                    reason: result["reason"].as_str().map(str::to_owned),
                }
            }
            Err(error) => SendOutcome {
                state: "refused".into(),
                reason: Some(error.to_string()),
            },
        }
    }

    pub fn start(&self, client: &str, request_id: &str, text: &str, folder: &str) -> StartOutcome {
        if !self.owns(client) {
            return StartOutcome {
                state: "refused".into(),
                session_id: None,
                reason: Some(format!("{client} is not enabled")),
            };
        }
        match self.call(
            client,
            "start",
            json!({"requestId": request_id, "text": text, "folder": folder}),
        ) {
            Ok(result) => StartOutcome {
                state: result["state"].as_str().unwrap_or("started").into(),
                session_id: result["sessionId"].as_str().map(str::to_owned),
                reason: result["reason"].as_str().map(str::to_owned),
            },
            Err(error) => StartOutcome {
                state: "refused".into(),
                session_id: None,
                reason: Some(error.to_string()),
            },
        }
    }

    pub fn take_inbound(&self) -> Vec<Delegate> {
        let ids: Vec<String> = self
            .live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .keys()
            .cloned()
            .collect();
        for id in ids {
            self.collect(&id);
        }
        self.inbound
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .drain(..)
            .collect()
    }

    pub fn catalog(&self) -> Value {
        catalog::catalog_json(&self.registry)
    }

    pub fn capabilities(&self, id: &str) -> Result<Value, AdapterError> {
        let row = self.registry.get(id)?;
        Ok(json!({
            "agentKey": id,
            "enabled": row.status == Status::Enabled,
            "declared": row.manifest.capabilities,
            "approvedPermissions": row.approved_permissions,
            "status": row.status,
            "reason": row.last_error,
        }))
    }

    pub fn health(&self, id: &str) -> Result<Value, AdapterError> {
        if !self.owns(id) {
            return Ok(json!({"ok": false, "reason": "adapter is not enabled"}));
        }
        self.call(id, "health", json!({}))
    }

    pub fn shutdown(&self) {
        let ids: Vec<String> = self
            .live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .keys()
            .cloned()
            .collect();
        for id in ids {
            if let Some(live) = self
                .live
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .remove(&id)
            {
                if let Live::Process(mut process) = live {
                    process.stop();
                }
            }
        }
    }

    fn probe(&self, id: &str) -> Result<Value, AdapterError> {
        let row = self.registry.get(id)?;
        if row.status != Status::Enabled {
            self.enable(id)?;
        }
        let health = self.health(id)?;
        let sessions = self.call(id, "listSessions", json!({}))?;
        Ok(json!({"health": health, "sessions": sessions, "rows": self.registry.settings_rows()?}))
    }

    fn call(&self, id: &str, method: &str, params: Value) -> Result<Value, AdapterError> {
        let mut live = self.live.lock().unwrap_or_else(PoisonError::into_inner);
        match live.get_mut(id) {
            Some(Live::Process(process)) => process.call(method, params),
            Some(Live::Local(demo)) => demo.call(method, params),
            None => Err(AdapterError::new(
                Code::Disabled,
                format!("{id} is not running"),
            )),
        }
    }

    fn collect(&self, id: &str) {
        let events = {
            let mut live = self.live.lock().unwrap_or_else(PoisonError::into_inner);
            match live.get_mut(id) {
                Some(Live::Process(process)) => process.take_events(),
                Some(Live::Local(demo)) => demo.take_events(),
                None => Vec::new(),
            }
        };
        if events.is_empty() {
            return;
        }
        let listed = self
            .call(id, "listSessions", json!({}))
            .ok()
            .and_then(|value| value["sessions"].as_array().cloned())
            .unwrap_or_default();
        let mut inbound = self.inbound.lock().unwrap_or_else(PoisonError::into_inner);
        for event in events {
            if event.event != "delegate" {
                let _ = crate::protocol::EVENTS.contains(&event.event.as_str());
                continue;
            }
            let from = event.params["fromSession"].as_str().unwrap_or_default();
            let owned = listed.iter().any(|session| session["id"] == from);
            let text = event.params["text"].as_str().unwrap_or_default();
            if !owned || text.is_empty() {
                continue;
            }
            inbound.push(Delegate {
                adapter_id: id.into(),
                from_session: from.into(),
                to: event.params["to"].as_str().map(str::to_owned),
                text: text.into(),
                reply_to: event.params["replyTo"].as_str().map(str::to_owned),
            });
        }
    }
}
