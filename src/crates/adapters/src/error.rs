//! Stable error codes adapters and the host share.
use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Code {
    InvalidManifest,
    DuplicateId,
    ReservedId,
    IncompatibleProtocol,
    Unapproved,
    Disabled,
    NotFound,
    Timeout,
    Crashed,
    CapabilityDenied,
    IdentityRejected,
    QueueFull,
    Io,
    Protocol,
}

impl Code {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::InvalidManifest => "invalidManifest",
            Self::DuplicateId => "duplicateId",
            Self::ReservedId => "reservedId",
            Self::IncompatibleProtocol => "incompatibleProtocol",
            Self::Unapproved => "unapproved",
            Self::Disabled => "disabled",
            Self::NotFound => "notFound",
            Self::Timeout => "timeout",
            Self::Crashed => "crashed",
            Self::CapabilityDenied => "capabilityDenied",
            Self::IdentityRejected => "identityRejected",
            Self::QueueFull => "queueFull",
            Self::Io => "io",
            Self::Protocol => "protocol",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AdapterError {
    pub code: Code,
    pub message: String,
}

impl AdapterError {
    pub fn new(code: Code, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl fmt::Display for AdapterError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code.as_str(), self.message)
    }
}

impl std::error::Error for AdapterError {}

impl From<std::io::Error> for AdapterError {
    fn from(error: std::io::Error) -> Self {
        Self::new(Code::Io, error.to_string())
    }
}

impl From<serde_json::Error> for AdapterError {
    fn from(error: serde_json::Error) -> Self {
        Self::new(Code::Protocol, error.to_string())
    }
}
