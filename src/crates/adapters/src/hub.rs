//! Owns imported adapters: import without running, enable after approval,
//! list sessions, send, start, and collect inbound delegations.
mod access;
mod events;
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
    updates: Mutex<BTreeMap<String, std::collections::VecDeque<crate::protocol::Event>>>,
}

impl AdapterHub {
    pub fn open(data: impl Into<PathBuf>) -> Arc<Self> {
        let hub = Arc::new(Self {
            registry: Registry::new(data),
            live: Mutex::new(BTreeMap::new()),
            inbound: Mutex::new(Vec::new()),
            updates: Mutex::new(BTreeMap::new()),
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
            if self.owns(id) {
                return Err(AdapterError::new(
                    Code::CapabilityDenied,
                    "disable before changing permissions",
                ));
            }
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
            self.registry.replace_manifest(id, Path::new(path))?;
            self.stop_live(id);
        } else if let Some(id) = params["rollback"].as_str() {
            self.registry.rollback(id)?;
            self.stop_live(id);
        } else if let Some(id) = params["uninstall"].as_str() {
            self.disable(id)?;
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
                self.registry.enabled(id, process.granted().to_vec())?;
                self.live
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .insert(id.into(), Live::Process(process));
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
        self.registry
            .enabled(id, self.registry.get(id)?.manifest.capabilities)?;
        Ok(())
    }

    fn stop_live(&self, id: &str) {
        self.updates
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(id);
        if let Some(Live::Process(mut process)) = self
            .live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(id)
        {
            process.stop();
        }
        self.inbound
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .retain(|event| event.adapter_id != id);
    }

    pub fn disable(&self, id: &str) -> Result<(), AdapterError> {
        self.stop_live(id);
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
        if !self.supports(client, "receive") {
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
        if !self.supports(client, "receive") || (require_reply && !self.supports(client, "reply")) {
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
        if !self.supports(client, "start")
            || (!folder.is_empty()
                && self
                    .project_folders(client, &[folder.to_owned()])
                    .is_empty())
        {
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
            if let Some(Live::Process(mut process)) = self
                .live
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .remove(&id)
            {
                process.stop();
            }
        }
    }

    fn probe(&self, id: &str) -> Result<Value, AdapterError> {
        let row = self.registry.get(id)?;
        let health = if row.status == Status::Enabled {
            self.health(id)?
        } else {
            if row.approved_permissions.is_empty() && row.status != Status::Approved {
                return Err(AdapterError::new(
                    Code::Unapproved,
                    "approve before testing",
                ));
            }
            let mut probe = Process::start(
                &row.manifest,
                &row.executable,
                &private_dir(self.registry.data_dir(), id),
                &uuid::Uuid::new_v4().simple().to_string(),
            )?;
            probe.stop();
            json!({"ok":true})
        };
        if health["ok"] != true {
            return Err(AdapterError::new(Code::Protocol, "health check failed"));
        }
        Ok(json!({"health":health, "rows":self.registry.settings_rows()?}))
    }

    pub fn call(&self, id: &str, method: &str, params: Value) -> Result<Value, AdapterError> {
        let capability = match method {
            "listSessions" => "list",
            "send" | "receipt" => "receive",
            "health" if self.owns(id) => "",
            "start" | "history" | "cancel" | "control" | "decide" => method,
            _ => {
                return Err(AdapterError::new(
                    Code::CapabilityDenied,
                    "method unavailable",
                ))
            }
        };
        if !capability.is_empty() && !self.supports(id, capability) {
            return Err(AdapterError::new(
                Code::CapabilityDenied,
                format!("{method} is not authorized"),
            ));
        }
        let mut live = self.live.lock().unwrap_or_else(PoisonError::into_inner);
        let request_id = params["requestId"].clone();
        let session_id = params["sessionId"].clone();
        let result = match live.get_mut(id) {
            Some(Live::Process(process)) => process.call(method, params),
            Some(Live::Local(demo)) => demo.call(method, params),
            None => Err(AdapterError::new(
                Code::Disabled,
                format!("{id} is not running"),
            )),
        }?;
        if matches!(method, "send" | "start")
            && result["state"] != "refused"
            && (result["requestId"] != request_id
                || result["sessionId"].as_str().is_none_or(str::is_empty)
                || (method == "send" && result["sessionId"] != session_id)
                || !matches!(
                    result["state"].as_str(),
                    Some("queued" | "started" | "completed")
                ))
        {
            return Err(AdapterError::new(
                Code::Protocol,
                "invalid delivery receipt",
            ));
        }
        Ok(result)
    }
}
