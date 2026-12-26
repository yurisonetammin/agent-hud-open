//! One adapter child process: handshake, bounded calls, crash isolation.
use crate::error::{AdapterError, Code};
use crate::manifest::{Manifest, PROTOCOL};
use crate::protocol::{parse_line, Event, Request, Response};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const CALL_TIMEOUT: Duration = Duration::from_secs(5);
const QUEUE_LIMIT: usize = 32;
const EVENT_LIMIT: usize = 256;

pub struct Process {
    child: Child,
    stdin: ChildStdin,
    lines: Receiver<Result<String, String>>,
    token: String,
    next_id: u64,
    last_event: Option<u64>,
    granted: Vec<String>,
    events: Arc<Mutex<VecDeque<Event>>>,
    failed: Option<AdapterError>,
}

impl Process {
    pub fn start(
        manifest: &Manifest,
        executable: &Path,
        data: &Path,
        token: &str,
    ) -> Result<Self, AdapterError> {
        fs_private(data)?;
        let mut command = Command::new(executable);
        command
            .args(&manifest.args)
            .current_dir(data)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .env("AGENTHUD_ADAPTER_TOKEN", token)
            .env("AGENTHUD_ADAPTER_ID", &manifest.id)
            .env("AGENTHUD_ADAPTER_DATA", data);
        let mut child = command.spawn()?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| AdapterError::new(Code::Io, "adapter stdin is missing"))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| AdapterError::new(Code::Io, "adapter stdout is missing"))?;
        let (send, lines) = mpsc::sync_channel(QUEUE_LIMIT);
        thread::Builder::new()
            .name(format!("adapter-{}", manifest.id))
            .spawn(move || {
                let mut reader = BufReader::new(stdout);
                loop {
                    // Bound both queued frames and an unterminated line.
                    let mut line = String::new();
                    let mut frame = reader.by_ref().take(1024 * 1024 + 1);
                    let item = match frame.read_line(&mut line) {
                        Ok(0) => break,
                        Ok(n) if n <= 1024 * 1024 => Ok(line),
                        Ok(_) => Err("adapter frame exceeds 1 MiB".to_owned()),
                        Err(error) => Err(error.to_string()),
                    };
                    let failed = item.is_err();
                    if send.send(item).is_err() || failed {
                        break;
                    }
                }
            })
            .map_err(|error| AdapterError::new(Code::Io, error.to_string()))?;
        let mut process = Self {
            child,
            stdin,
            lines,
            token: token.into(),
            next_id: 1,
            last_event: None,
            granted: Vec::new(),
            events: Arc::new(Mutex::new(VecDeque::new())),
            failed: None,
        };
        process.handshake(manifest)?;
        if process.healthy()?["ok"] != true {
            return Err(AdapterError::new(
                Code::Protocol,
                "adapter health check failed",
            ));
        }
        Ok(process)
    }

    fn handshake(&mut self, manifest: &Manifest) -> Result<(), AdapterError> {
        let result = self.call(
            "initialize",
            json!({
                "protocol": PROTOCOL,
                "adapterId": manifest.id,
                "host": "agent-hud",
            }),
        )?;
        let spoken = result["protocol"].as_u64().unwrap_or(0) as u32;
        if spoken != PROTOCOL {
            return Err(AdapterError::new(
                Code::IncompatibleProtocol,
                format!("adapter initialized protocol {spoken}"),
            ));
        }
        if result["adapterId"].as_str() != Some(manifest.id.as_str()) {
            return Err(AdapterError::new(
                Code::IdentityRejected,
                "initialize returned a different adapter id",
            ));
        }
        let claimed = result["capabilities"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let mut granted = Vec::new();
        for item in claimed {
            let Some(name) = item.as_str() else {
                continue;
            };
            if !manifest.wants(name) {
                return Err(AdapterError::new(
                    Code::CapabilityDenied,
                    format!("handshake claimed undeclared capability {name}"),
                ));
            }
            granted.push(name.to_owned());
        }
        if granted.is_empty() {
            return Err(AdapterError::new(
                Code::CapabilityDenied,
                "handshake granted no capabilities",
            ));
        }
        self.granted = granted;
        Ok(())
    }

    pub fn granted(&self) -> &[String] {
        &self.granted
    }

    pub fn healthy(&mut self) -> Result<Value, AdapterError> {
        self.call("health", json!({}))
    }

    pub fn call(&mut self, method: &str, params: Value) -> Result<Value, AdapterError> {
        if let Some(error) = &self.failed {
            return Err(error.clone());
        }
        if !crate::protocol::METHODS.contains(&method) {
            return Err(AdapterError::new(
                Code::Protocol,
                format!("unknown method {method}"),
            ));
        }
        if self.pending_events() >= EVENT_LIMIT {
            return Err(AdapterError::new(
                Code::QueueFull,
                "adapter event queue is full",
            ));
        }
        let id = self.next_id.to_string();
        self.next_id += 1;
        let request = Request::new(id.clone(), self.token.clone(), method, params);
        let mut line = serde_json::to_vec(&request)?;
        line.push(b'\n');
        if let Err(error) = self.stdin.write_all(&line).and_then(|_| self.stdin.flush()) {
            return Err(self.fail(Code::Crashed, error.to_string()));
        }
        let deadline = Instant::now() + CALL_TIMEOUT;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                let _ = self.child.kill();
                return Err(self.fail(Code::Timeout, format!("{method} timed out")));
            }
            match self.lines.recv_timeout(left) {
                Ok(Ok(text)) => {
                    let value = parse_line(text.trim())?;
                    if value.get("event").is_some() {
                        self.push_event(value)?;
                        continue;
                    }
                    let response: Response = serde_json::from_value(value)?;
                    if response.id != id {
                        return Err(self.fail(Code::Protocol, "response id did not match".into()));
                    }
                    if response.ok {
                        self.drain_ready()?;
                        return Ok(response.result.unwrap_or(Value::Null));
                    }
                    let error = response.error.unwrap_or(crate::protocol::ProtocolError {
                        code: Code::Protocol.as_str().into(),
                        message: "adapter refused the call".into(),
                    });
                    return Err(AdapterError::new(Code::Protocol, error.message));
                }
                Ok(Err(error)) => return Err(self.fail(Code::Crashed, error)),
                Err(RecvTimeoutError::Timeout) => {
                    let _ = self.child.kill();
                    return Err(self.fail(Code::Timeout, format!("{method} timed out")));
                }
                Err(RecvTimeoutError::Disconnected) => {
                    return Err(self.fail(Code::Crashed, "adapter closed stdout".into()));
                }
            }
        }
    }

    pub fn take_events(&mut self) -> Result<Vec<Event>, AdapterError> {
        // An unsolicited delegation may arrive while no request is in flight.
        if let Some(error) = &self.failed {
            return Err(error.clone());
        }
        self.drain_ready()?;
        if self.child.try_wait()?.is_some() {
            return Err(self.fail(Code::Crashed, "adapter stopped".into()));
        }
        let mut events = self.events.lock().unwrap_or_else(|e| e.into_inner());
        Ok(events.drain(..).collect())
    }

    pub fn stop(&mut self) {
        let _ = self.call("shutdown", json!({}));
        let _ = self.child.kill();
        let _ = self.child.wait();
    }

    fn drain_ready(&mut self) -> Result<(), AdapterError> {
        for _ in 0..QUEUE_LIMIT {
            let Ok(line) = self.lines.try_recv() else {
                break;
            };
            let text = line.map_err(|error| AdapterError::new(Code::Crashed, error))?;
            let value = parse_line(text.trim())?;
            if value.get("event").is_some() {
                self.push_event(value)?;
            }
        }
        Ok(())
    }

    fn pending_events(&self) -> usize {
        self.events.lock().unwrap_or_else(|e| e.into_inner()).len()
    }

    fn push_event(&mut self, value: Value) -> Result<(), AdapterError> {
        let event: Event = serde_json::from_value(value)?;
        if !crate::protocol::EVENTS.contains(&event.event.as_str()) {
            return Err(AdapterError::new(Code::Protocol, "unknown event"));
        }
        if self.last_event.is_some_and(|last| event.seq <= last) {
            return Ok(());
        }
        self.last_event = Some(event.seq);
        let mut events = self.events.lock().unwrap_or_else(|e| e.into_inner());
        if events.len() >= EVENT_LIMIT {
            return Err(AdapterError::new(Code::QueueFull, "event queue is full"));
        }
        events.push_back(event);
        Ok(())
    }

    fn fail(&mut self, code: Code, message: String) -> AdapterError {
        let error = AdapterError::new(code, message);
        self.failed = Some(error.clone());
        error
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn fs_private(data: &Path) -> Result<(), AdapterError> {
    std::fs::create_dir_all(data)?;
    Ok(())
}

/// In-process stand-in used by tests that should not spawn a binary.
pub struct LocalDemo {
    inner: crate::demo::Demo,
}

impl LocalDemo {
    pub fn new(id: &str) -> Self {
        Self {
            inner: crate::demo::Demo::new(id),
        }
    }

    pub fn call(&mut self, method: &str, params: Value) -> Result<Value, AdapterError> {
        self.inner.handle(method, params)
    }

    pub fn take_events(&mut self) -> Vec<Event> {
        self.inner.take_events()
    }
}

pub fn private_dir(root: &Path, id: &str) -> PathBuf {
    root.join("adapters").join(id)
}
