//! JSON-lines messages between the host and one adapter process.
use crate::error::{AdapterError, Code};
use crate::manifest::PROTOCOL;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub v: u32,
    pub id: String,
    pub token: String,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Response {
    pub v: u32,
    pub id: String,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<ProtocolError>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolError {
    pub code: String,
    pub message: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub v: u32,
    pub event: String,
    #[serde(default)]
    pub seq: u64,
    #[serde(default)]
    pub params: Value,
}

impl Request {
    pub fn new(
        id: impl Into<String>,
        token: impl Into<String>,
        method: &str,
        params: Value,
    ) -> Self {
        Self {
            v: PROTOCOL,
            id: id.into(),
            token: token.into(),
            method: method.into(),
            params,
        }
    }
}

impl Response {
    pub fn ok(id: impl Into<String>, result: Value) -> Self {
        Self {
            v: PROTOCOL,
            id: id.into(),
            ok: true,
            result: Some(result),
            error: None,
        }
    }

    pub fn err(id: impl Into<String>, code: Code, message: impl Into<String>) -> Self {
        Self {
            v: PROTOCOL,
            id: id.into(),
            ok: false,
            result: None,
            error: Some(ProtocolError {
                code: code.as_str().into(),
                message: message.into(),
            }),
        }
    }
}

pub fn parse_line(line: &str) -> Result<Value, AdapterError> {
    let value: Value = serde_json::from_str(line)?;
    if value.get("v").and_then(Value::as_u64) != Some(u64::from(PROTOCOL)) {
        return Err(AdapterError::new(
            Code::IncompatibleProtocol,
            "message version is not 1",
        ));
    }
    Ok(value)
}

pub const METHODS: &[&str] = &[
    "initialize",
    "health",
    "listSessions",
    "history",
    "start",
    "send",
    "receipt",
    "cancel",
    "control",
    "decide",
    "shutdown",
];

pub const EVENTS: &[&str] = &[
    "session",
    "turn",
    "message",
    "request",
    "capability",
    "disconnect",
    "delegate",
];
