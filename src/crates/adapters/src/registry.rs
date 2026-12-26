//! On-disk registry of imported adapters. Import records the manifest;
//! approval and enable are separate steps, and neither rewrites built-in
//! client settings.
use crate::error::{AdapterError, Code};
use crate::ids::is_custom_id;
use crate::manifest::Manifest;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const FILE: &str = "external-adapters.json";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Imported,
    Approved,
    Enabled,
    Disabled,
    Failed,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub manifest_path: PathBuf,
    pub executable: PathBuf,
    pub manifest: Manifest,
    pub status: Status,
    #[serde(default)]
    pub negotiated: Vec<String>,
    pub approved_permissions: Vec<String>,
    pub imported_at_ms: u64,
    pub previous: Option<Manifest>,
    #[serde(default)]
    previous_paths: Option<(PathBuf, PathBuf)>,
    pub last_error: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Store {
    adapters: BTreeMap<String, Row>,
}

impl Row {
    pub fn allows(&self, capability: &str) -> bool {
        let permission = match capability {
            "list" => "sessions",
            "history" => "history",
            "start" => "start",
            "send" | "receive" | "reply" | "cancel" | "control" | "decide" => "messages",
            _ => return false,
        };
        self.status == Status::Enabled
            && self.manifest.wants(capability)
            && self.negotiated.iter().any(|c| c == capability)
            && self.approved_permissions.iter().any(|p| p == permission)
    }
}

pub struct Registry {
    data: PathBuf,
}

impl Registry {
    pub fn new(data: impl Into<PathBuf>) -> Self {
        Self { data: data.into() }
    }

    pub fn data_dir(&self) -> &Path {
        &self.data
    }

    fn path(&self) -> PathBuf {
        self.data.join(FILE)
    }

    fn load(&self) -> Result<Store, AdapterError> {
        match fs::read(self.path()) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|error| AdapterError::new(Code::Protocol, error.to_string())),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Store::default()),
            Err(error) => Err(error.into()),
        }
    }

    fn save(&self, store: &Store) -> Result<(), AdapterError> {
        fs::create_dir_all(&self.data)?;
        let temp = self.data.join(format!(".{FILE}.tmp"));
        fs::write(&temp, serde_json::to_vec_pretty(store)?)?;
        fs::rename(temp, self.path())?;
        Ok(())
    }

    pub fn rows(&self) -> Result<Vec<(String, Row)>, AdapterError> {
        Ok(self.load()?.adapters.into_iter().collect())
    }

    pub fn get(&self, id: &str) -> Result<Row, AdapterError> {
        self.load()?
            .adapters
            .remove(id)
            .ok_or_else(|| AdapterError::new(Code::NotFound, format!("{id} is not registered")))
    }

    /// Records a manifest. Does not start the executable.
    pub fn import(&self, manifest_path: &Path) -> Result<Row, AdapterError> {
        let path = manifest_path.canonicalize().map_err(|error| {
            AdapterError::new(Code::InvalidManifest, format!("manifest: {error}"))
        })?;
        let manifest = Manifest::parse(&fs::read(&path)?)?;
        let executable = manifest.resolve_executable(&path)?;
        let mut store = self.load()?;
        if store.adapters.contains_key(&manifest.id) {
            return Err(AdapterError::new(
                Code::DuplicateId,
                format!("{} is already registered", manifest.id),
            ));
        }
        let row = Row {
            manifest_path: path,
            executable,
            manifest: manifest.clone(),
            status: Status::Imported,
            negotiated: Vec::new(),
            approved_permissions: Vec::new(),
            imported_at_ms: now_ms(),
            previous: None,
            previous_paths: None,
            last_error: None,
        };
        store.adapters.insert(manifest.id, row.clone());
        self.save(&store)?;
        Ok(row)
    }

    pub fn approve(&self, id: &str, permissions: &[String]) -> Result<Row, AdapterError> {
        self.update(id, |row| {
            for permission in permissions {
                if !row
                    .manifest
                    .permissions
                    .iter()
                    .any(|item| item == permission)
                {
                    return Err(AdapterError::new(
                        Code::CapabilityDenied,
                        format!("{permission} was not declared"),
                    ));
                }
            }
            row.approved_permissions = permissions.to_vec();
            row.status = Status::Approved;
            row.last_error = None;
            Ok(())
        })
    }

    pub(crate) fn enabled(&self, id: &str, negotiated: Vec<String>) -> Result<Row, AdapterError> {
        self.update(id, |row| {
            row.status = Status::Enabled;
            row.negotiated = negotiated;
            row.last_error = None;
            Ok(())
        })
    }

    pub fn mark(
        &self,
        id: &str,
        status: Status,
        error: Option<String>,
    ) -> Result<Row, AdapterError> {
        self.update(id, |row| {
            row.status = status;
            row.last_error = error;
            Ok(())
        })
    }

    pub fn replace_manifest(&self, id: &str, manifest_path: &Path) -> Result<Row, AdapterError> {
        let path = manifest_path.canonicalize()?;
        let manifest = Manifest::parse(&fs::read(&path)?)?;
        if manifest.id != id {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "updated manifest changed the adapter id",
            ));
        }
        let executable = manifest.resolve_executable(&path)?;
        self.update(id, |row| {
            row.previous = Some(row.manifest.clone());
            row.previous_paths = Some((row.manifest_path.clone(), row.executable.clone()));
            row.manifest = manifest;
            row.manifest_path = path;
            row.executable = executable;
            row.status = Status::Imported;
            row.last_error = None;
            row.approved_permissions.clear();
            Ok(())
        })
    }

    pub fn rollback(&self, id: &str) -> Result<Row, AdapterError> {
        self.update(id, |row| {
            let previous = row.previous.take().ok_or_else(|| {
                AdapterError::new(Code::NotFound, "no previous manifest to restore")
            })?;
            let (path, executable) = row.previous_paths.take().ok_or_else(|| {
                AdapterError::new(
                    Code::NotFound,
                    "legacy entry lacks the original paths; reimport the original manifest",
                )
            })?;
            if previous.resolve_executable(&path)? != executable {
                return Err(AdapterError::new(
                    Code::InvalidManifest,
                    "original executable has changed",
                ));
            }
            row.manifest = previous;
            row.manifest_path = path;
            row.executable = executable;
            row.approved_permissions.clear();
            row.last_error = None;
            row.status = Status::Imported;
            Ok(())
        })
    }

    pub fn remove(&self, id: &str) -> Result<Row, AdapterError> {
        if !is_custom_id(id) {
            return Err(AdapterError::new(
                Code::InvalidManifest,
                "not an adapter id",
            ));
        }
        let mut store = self.load()?;
        let row = store
            .adapters
            .remove(id)
            .ok_or_else(|| AdapterError::new(Code::NotFound, format!("{id} is not registered")))?;
        self.save(&store)?;
        let private = self.data.join("adapters").join(id);
        let _ = fs::remove_dir_all(private);
        Ok(row)
    }

    fn update(
        &self,
        id: &str,
        edit: impl FnOnce(&mut Row) -> Result<(), AdapterError>,
    ) -> Result<Row, AdapterError> {
        let mut store = self.load()?;
        let row = store
            .adapters
            .get_mut(id)
            .ok_or_else(|| AdapterError::new(Code::NotFound, format!("{id} is not registered")))?;
        edit(row)?;
        let cloned = row.clone();
        self.save(&store)?;
        Ok(cloned)
    }

    pub fn settings_rows(&self) -> Result<Value, AdapterError> {
        let rows = self
            .rows()?
            .into_iter()
            .map(|(id, row)| {
                json!({
                    "id": id,
                    "name": row.manifest.name,
                    "format": "adapter",
                    "version": row.manifest.version,
                    "status": row.status,
                    "enabled": row.status == Status::Enabled,
                    "approved": !row.approved_permissions.is_empty()
                        || row.status == Status::Approved
                        || row.status == Status::Enabled,
                    "capabilities": row.manifest.capabilities,
                    "permissions": row.manifest.permissions,
                    "approvedPermissions": row.approved_permissions,
                    "executable": row.executable,
                    "args": row.manifest.args,
                    "manifestPath": row.manifest_path,
                    "canRollback": row.previous_paths.is_some(),
                    "reason": row.last_error,
                })
            })
            .collect::<Vec<_>>();
        Ok(json!(rows))
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
