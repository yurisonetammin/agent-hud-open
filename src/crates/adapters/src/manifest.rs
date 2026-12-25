//! The adapter manifest: identity, launch, declared capabilities and
//! permissions. Importing a file never starts the program.
use crate::error::{AdapterError, Code};
use crate::ids::{is_builtin, is_custom_id, valid_name};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const SCHEMA: &str = "agenthud.adapter.v1";
pub const PROTOCOL: u32 = 1;

const CAPABILITIES: &[&str] = &[
    "list", "history", "start", "send", "receive", "reply", "cancel", "control", "decide",
];
const PERMISSIONS: &[&str] = &["sessions", "messages", "history", "start", "projects"];
const SYSTEMS: &[&str] = &["windows", "macos", "linux"];

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolRange {
    pub min: u32,
    pub max: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub schema: String,
    pub id: String,
    pub name: String,
    pub version: String,
    pub protocol: ProtocolRange,
    #[serde(default)]
    pub provider: String,
    pub systems: Vec<String>,
    #[serde(default)]
    pub engine: String,
    pub executable: String,
    #[serde(default)]
    pub args: Vec<String>,
    pub capabilities: Vec<String>,
    pub permissions: Vec<String>,
    #[serde(default = "default_scope")]
    pub data_scope: String,
}

fn default_scope() -> String {
    "adapter-private".into()
}

impl Manifest {
    pub fn parse(bytes: &[u8]) -> Result<Self, AdapterError> {
        let manifest: Self = serde_json::from_slice(bytes)
            .map_err(|error| AdapterError::new(Code::InvalidManifest, error.to_string()))?;
        manifest.validate()?;
        Ok(manifest)
    }

    pub fn validate(&self) -> Result<(), AdapterError> {
        if self.schema != SCHEMA {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                format!("schema must be {SCHEMA}"),
            ));
        }
        if is_builtin(&self.id) {
            return Err(AdapterError::new(
                Code::ReservedId,
                format!("{} is a built-in client id", self.id),
            ));
        }
        if !is_custom_id(&self.id) {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "id must be custom-<slug>",
            ));
        }
        if !valid_name(&self.name) {
            return Err(AdapterError::new(Code::InvalidManifest, "invalid name"));
        }
        if self.version.trim().is_empty() || self.version.len() > 40 {
            return Err(AdapterError::new(Code::InvalidManifest, "invalid version"));
        }
        if self.protocol.min == 0 || self.protocol.min > self.protocol.max {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "protocol range is empty",
            ));
        }
        if self.protocol.min > PROTOCOL || self.protocol.max < PROTOCOL {
            return Err(AdapterError::new(
                Code::IncompatibleProtocol,
                format!(
                    "adapter speaks {}-{}, host speaks {PROTOCOL}",
                    self.protocol.min, self.protocol.max
                ),
            ));
        }
        if self.systems.is_empty()
            || self
                .systems
                .iter()
                .any(|system| !SYSTEMS.contains(&system.as_str()))
        {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "systems must name windows, macos or linux",
            ));
        }
        if self.capabilities.is_empty()
            || self
                .capabilities
                .iter()
                .any(|item| !CAPABILITIES.contains(&item.as_str()))
        {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "unknown or empty capabilities",
            ));
        }
        if self
            .permissions
            .iter()
            .any(|item| !PERMISSIONS.contains(&item.as_str()))
        {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "unknown permission",
            ));
        }
        if self.executable.trim().is_empty() || self.executable.contains('\0') {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "executable is required",
            ));
        }
        if self.args.iter().any(|arg| arg.contains('\0')) {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "argument contains NUL",
            ));
        }
        Ok(())
    }

    pub fn resolve_executable(&self, manifest_path: &Path) -> Result<PathBuf, AdapterError> {
        let raw = Path::new(&self.executable);
        let joined = if raw.is_absolute() {
            raw.to_path_buf()
        } else {
            manifest_path
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .join(raw)
        };
        if joined
            .components()
            .any(|part| matches!(part, std::path::Component::ParentDir))
        {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "executable path must not contain ..",
            ));
        }
        let resolved = joined.canonicalize().map_err(|error| {
            AdapterError::new(
                Code::InvalidManifest,
                format!("executable is missing: {error}"),
            )
        })?;
        if !resolved.is_file() {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "executable must be a file",
            ));
        }
        Ok(resolved)
    }

    pub fn wants(&self, capability: &str) -> bool {
        self.capabilities.iter().any(|item| item == capability)
    }
}

pub fn schema_json() -> serde_json::Value {
    serde_json::json!({
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": SCHEMA,
        "type": "object",
        "required": ["schema", "id", "name", "version", "protocol", "systems", "executable", "capabilities", "permissions"],
        "properties": {
            "schema": { "const": SCHEMA },
            "id": { "type": "string", "pattern": "^custom-[a-z0-9]+(-[a-z0-9]+)*$" },
            "name": { "type": "string", "minLength": 1, "maxLength": 80 },
            "version": { "type": "string" },
            "protocol": {
                "type": "object",
                "required": ["min", "max"],
                "properties": { "min": { "type": "integer" }, "max": { "type": "integer" } }
            },
            "systems": { "type": "array", "items": { "enum": SYSTEMS } },
            "executable": { "type": "string" },
            "args": { "type": "array", "items": { "type": "string" } },
            "capabilities": { "type": "array", "items": { "enum": CAPABILITIES } },
            "permissions": { "type": "array", "items": { "enum": PERMISSIONS } }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Manifest {
        Manifest {
            schema: SCHEMA.into(),
            id: "custom-demo".into(),
            name: "Demo".into(),
            version: "1.0.0".into(),
            protocol: ProtocolRange { min: 1, max: 1 },
            provider: "local".into(),
            systems: vec!["windows".into()],
            engine: "demo".into(),
            executable: "demo.exe".into(),
            args: vec![],
            capabilities: vec!["list".into(), "send".into(), "reply".into()],
            permissions: vec!["sessions".into(), "messages".into()],
            data_scope: "adapter-private".into(),
        }
    }

    #[test]
    fn rejects_builtin_ids_and_unknown_capabilities() {
        let mut manifest = sample();
        manifest.id = "codex".into();
        assert_eq!(manifest.validate().unwrap_err().code, Code::ReservedId);
        let mut manifest = sample();
        manifest.capabilities = vec!["teleport".into()];
        assert_eq!(manifest.validate().unwrap_err().code, Code::InvalidManifest);
        let mut manifest = sample();
        manifest.protocol = ProtocolRange { min: 9, max: 9 };
        assert_eq!(
            manifest.validate().unwrap_err().code,
            Code::IncompatibleProtocol
        );
        sample().validate().unwrap();
    }
}
