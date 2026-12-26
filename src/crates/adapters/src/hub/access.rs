//! Shared capability queries for adapter sessions, settings and MCP.
use super::*;
use crate::catalog;

impl AdapterHub {
    pub fn catalog(&self) -> Value {
        catalog::catalog_json(&self.registry)
    }

    pub fn capabilities(&self, id: &str) -> Result<Value, AdapterError> {
        let row = self.registry.get(id)?;
        Ok(json!({
            "agentKey": id,
            "enabled": row.status == Status::Enabled,
            "effective": row.manifest.capabilities.iter().filter(|c| row.allows(c)).collect::<Vec<_>>(),
            "declared": row.manifest.capabilities,
            "approvedPermissions": row.approved_permissions,
            "status": row.status,
            "reason": row.last_error,
        }))
    }

    pub fn supports(&self, id: &str, capability: &str) -> bool {
        self.registry
            .get(id)
            .is_ok_and(|row| row.allows(capability))
    }

    pub fn project_folders(&self, id: &str, folders: &[String]) -> Vec<String> {
        if self.registry.get(id).is_ok_and(|row| {
            row.allows("start") && row.approved_permissions.iter().any(|p| p == "projects")
        }) {
            folders.to_vec()
        } else {
            Vec::new()
        }
    }

    pub fn start_clients(&self) -> Vec<String> {
        self.registry
            .rows()
            .unwrap_or_default()
            .into_iter()
            .filter(|(_, row)| row.allows("start") && row.allows("list"))
            .map(|(id, _)| id)
            .collect()
    }
}
