//! A demo adapter that keeps sessions in memory, accepts messages and can
//! emit an explicit reply. The same logic runs in-process and as the
//! `agent-hud-adapter-demo` binary.
use crate::error::{AdapterError, Code};
use crate::manifest::PROTOCOL;
use crate::protocol::{Event, Request, Response};
use serde_json::{json, Value};
use std::collections::{BTreeMap, VecDeque};
use std::io::{BufRead, Write};

#[derive(Clone)]
struct Session {
    id: String,
    title: String,
    cwd: Option<String>,
    state: String,
    history: Vec<Value>,
}

struct Record {
    method: &'static str,
    params: Value,
    receipt: Value,
}

pub struct Demo {
    id: String,
    token: Option<String>,
    sessions: BTreeMap<String, Session>,
    receipts: BTreeMap<String, Record>,
    events: VecDeque<Event>,
    seq: u64,
}

impl Demo {
    pub fn new(id: &str) -> Self {
        let mut demo = Self {
            id: id.into(),
            token: std::env::var("AGENTHUD_ADAPTER_TOKEN").ok(),
            sessions: BTreeMap::new(),
            receipts: BTreeMap::new(),
            events: VecDeque::new(),
            seq: 0,
        };
        let first = demo.next_session();
        demo.sessions.insert(
            first.clone(),
            Session {
                id: first,
                title: "Demo session".into(),
                cwd: None,
                state: "idle".into(),
                history: Vec::new(),
            },
        );
        demo
    }

    pub fn handle(&mut self, method: &str, params: Value) -> Result<Value, AdapterError> {
        match method {
            "initialize" => Ok(json!({
                "protocol": PROTOCOL,
                "adapterId": self.id,
                "capabilities": ["list", "history", "start", "send", "receive", "reply", "cancel"],
            })),
            "health" => Ok(json!({"ok": true, "sessions": self.sessions.len()})),
            "listSessions" => Ok(json!({
                "sessions": self.sessions.values().map(session_row).collect::<Vec<_>>()
            })),
            "history" => {
                let id = params["sessionId"].as_str().unwrap_or_default();
                let session = self.session(id)?;
                Ok(json!({"messages": session.history}))
            }
            "start" => self.deliver("start", params),
            "send" => self.deliver("send", params),
            "receipt" => {
                let request = params["requestId"].as_str().unwrap_or_default();
                self.receipts
                    .get(request)
                    .map(|record| record.receipt.clone())
                    .ok_or_else(|| AdapterError::new(Code::NotFound, "unknown receipt"))
            }
            "cancel" => {
                let request = params["requestId"].as_str().unwrap_or_default();
                if let Some(record) = self.receipts.get_mut(request) {
                    record.receipt["state"] = json!("cancelled");
                    return Ok(record.receipt.clone());
                }
                Err(AdapterError::new(Code::NotFound, "unknown receipt"))
            }
            "shutdown" => Ok(json!({"stopped": true})),
            other => Err(AdapterError::new(
                Code::Protocol,
                format!("unknown method {other}"),
            )),
        }
    }

    pub fn take_events(&mut self) -> Vec<Event> {
        self.events.drain(..).collect()
    }

    fn next_session(&self) -> String {
        let prefix = if self.id == "custom-demo" {
            "demo"
        } else {
            &self.id
        };
        format!("{prefix}-{}", self.sessions.len() + 1)
    }

    fn deliver(&mut self, method: &'static str, params: Value) -> Result<Value, AdapterError> {
        let request_id = params["requestId"]
            .as_str()
            .filter(|id| !id.trim().is_empty())
            .ok_or_else(|| AdapterError::new(Code::Protocol, "requestId is required"))?;
        if let Some(record) = self.receipts.get(request_id) {
            if record.method != method || record.params != params {
                return Err(AdapterError::new(Code::Protocol, "conflicting requestId"));
            }
            return Ok(record.receipt.clone());
        }
        let receipt = if method == "start" {
            self.start(request_id, &params)
        } else {
            self.send(request_id, &params)?
        };
        self.receipts.insert(
            request_id.into(),
            Record {
                method,
                params,
                receipt: receipt.clone(),
            },
        );
        Ok(receipt)
    }

    fn start(&mut self, request_id: &str, params: &Value) -> Value {
        let id = self.next_session();
        let text = params["text"].as_str().unwrap_or_default().to_owned();
        let mut session = Session {
            id: id.clone(),
            title: "Started demo session".into(),
            cwd: params["folder"].as_str().map(str::to_owned),
            state: "idle".into(),
            history: Vec::new(),
        };
        if !text.is_empty() {
            session.history.push(json!({"role":"user","text": text}));
        }
        self.sessions.insert(id.clone(), session);
        json!({
            "requestId": request_id,
            "sessionId": id,
            "state": "started",
        })
    }

    fn send(&mut self, request_id: &str, params: &Value) -> Result<Value, AdapterError> {
        let session_id = params["sessionId"].as_str().unwrap_or_default().to_owned();
        let text = params["text"].as_str().unwrap_or_default().to_owned();
        {
            let session = self.session_mut(&session_id)?;
            session.history.push(json!({"role":"user","text": text}));
            session.state = "idle".into();
        }
        let receipt = json!({
            "requestId": request_id,
            "sessionId": session_id,
            "state": "queued",
        });
        if params["requireReply"] == true {
            let reply = params["replyText"]
                .as_str()
                .unwrap_or("demo-reply")
                .to_owned();
            if let Some(session) = self.sessions.get_mut(&session_id) {
                session
                    .history
                    .push(json!({"role":"assistant","text": reply}));
            }
            self.push_event(
                "delegate",
                json!({
                    "fromSession": session_id,
                    "replyTo": params["messageId"],
                    "text": reply,
                    "token": self.token,
                }),
            );
        }
        Ok(receipt)
    }

    fn session(&self, id: &str) -> Result<&Session, AdapterError> {
        self.sessions
            .get(id)
            .ok_or_else(|| AdapterError::new(Code::NotFound, "unknown session"))
    }

    fn session_mut(&mut self, id: &str) -> Result<&mut Session, AdapterError> {
        self.sessions
            .get_mut(id)
            .ok_or_else(|| AdapterError::new(Code::NotFound, "unknown session"))
    }

    fn push_event(&mut self, event: &str, params: Value) {
        self.seq += 1;
        self.events.push_back(Event {
            v: PROTOCOL,
            event: event.into(),
            seq: self.seq,
            params,
        });
    }

    fn check_token(&self, token: &str) -> Result<(), AdapterError> {
        match &self.token {
            Some(expected) if expected == token => Ok(()),
            Some(_) => Err(AdapterError::new(
                Code::IdentityRejected,
                "adapter token did not match",
            )),
            None => Ok(()),
        }
    }
}

fn session_row(session: &Session) -> Value {
    json!({
        "id": session.id,
        "title": session.title,
        "cwd": session.cwd,
        "state": session.state,
        "parentId": null,
        "updatedAt": "2026-12-25T00:00:00Z",
    })
}

/// Speak the protocol on stdin/stdout until shutdown or EOF.
pub fn run_stdio() -> i32 {
    let id = std::env::var("AGENTHUD_ADAPTER_ID").unwrap_or_else(|_| "custom-demo".into());
    let mut demo = Demo::new(&id);
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else {
            return 1;
        };
        if line.trim().is_empty() {
            continue;
        }
        let request: Request = match serde_json::from_str(&line) {
            Ok(request) => request,
            Err(error) => {
                let _ = writeln!(
                    stdout,
                    "{}",
                    serde_json::to_string(&Response::err("0", Code::Protocol, error.to_string()))
                        .unwrap_or_default()
                );
                continue;
            }
        };
        if demo.check_token(&request.token).is_err() {
            let _ = writeln!(
                stdout,
                "{}",
                serde_json::to_string(&Response::err(
                    request.id,
                    Code::IdentityRejected,
                    "adapter token did not match"
                ))
                .unwrap_or_default()
            );
            continue;
        }
        let response = match demo.handle(&request.method, request.params) {
            Ok(result) => Response::ok(&request.id, result),
            Err(error) => Response::err(&request.id, error.code, error.message),
        };
        if writeln!(
            stdout,
            "{}",
            serde_json::to_string(&response).unwrap_or_default()
        )
        .is_err()
        {
            return 1;
        }
        for event in demo.take_events() {
            if writeln!(
                stdout,
                "{}",
                serde_json::to_string(&event).unwrap_or_default()
            )
            .is_err()
            {
                return 1;
            }
        }
        let _ = stdout.flush();
        if request.method == "shutdown" {
            return 0;
        }
    }
    0
}
