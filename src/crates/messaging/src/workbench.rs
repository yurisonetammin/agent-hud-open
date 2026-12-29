//! Single-session, short-lived local workbench grants. No grant secret or
//! native session ID is sent to the browser. Recheck even for a receipt.
use super::*;
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Grant {
    project: String,
    session: String,
    issued: u64,
    expires: u64,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn authorize(directory: &Path, params: &Value, at: u64) -> Option<Grant> {
    let secret = params["secret"].as_str()?;
    if secret.len() != 64 || !secret.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let path = directory.join(format!("{:x}.json", Sha256::digest(secret.as_bytes())));
    let grant: Grant = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    (grant.issued <= at
        && at < grant.expires
        && grant.expires - grant.issued <= 900_000
        && Path::new(&grant.project).is_absolute()
        && uuid::Uuid::parse_str(&grant.session).is_ok()
        && params["session"] == grant.session
        && params["project"] == grant.project)
        .then_some(grant)
}

fn target<'a>(snapshot: &'a Value, grant: &Grant) -> Option<&'a Value> {
    let mut matches = snapshot["sessions"]
        .as_array()?
        .iter()
        .filter(|s| s["id"] == grant.session);
    let s = matches.next()?;
    (matches.next().is_none()
        && s["source"] == "codex"
        && s["clientId"] == "codex-desktop"
        && s["cwd"]
            .as_str()
            .is_some_and(|cwd| Path::new(cwd) == Path::new(&grant.project))
        && s["parentId"].is_null()
        && s["archived"] != true
        && s["state"] != "archived")
        .then_some(s)
}

fn valid_text(text: &str) -> bool {
    !text.trim().is_empty() && !text.contains('\0') && text.len() <= 8192
}

impl Messaging {
    /// Return only configured local wake routes. A matching window and Stop
    /// hook are checked separately at delivery time, never promised here.
    pub fn workbench_inboxes(&mut self, host: &Host<'_>, project: &Path) -> Value {
        let snapshot = host.snapshot;
        self.preferences = Preferences::read(&snapshot["settings"]);
        if !self.preferences.enabled
            || snapshot["mode"] != "live"
            || snapshot["settings"]["hudTools"] != true
            || !project.is_absolute()
        {
            return json!([]);
        }
        let mut counts = std::collections::HashMap::new();
        for id in snapshot["sessions"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|s| s["id"].as_str())
        {
            *counts.entry(id).or_insert(0usize) += 1;
        }
        let rows = sessions(snapshot)
            .filter_map(|s| {
                let id = s["id"].as_str()?;
                let source = s["source"].as_str()?;
                let provider = Provider::parse(source)?;
                if counts.get(id) != Some(&1)
                    || Path::new(s["cwd"].as_str()?) != project
                    || s["archived"] == true
                    || s["state"] == "archived"
                    || !agent_on(snapshot, source)
                    || self
                        .closed(source, Use::Messages, By::Agent, language(snapshot))
                        .is_some()
                    || self
                        .closed(source, Use::Wake, By::Agent, language(snapshot))
                        .is_some()
                    || !self.clients.desktop_inbox(provider, id)
                {
                    return None;
                }
                Some(json!({"id":id,"source":source,"route":"desktopWakeOnly"}))
            })
            .collect::<Vec<_>>();
        Value::Array(rows)
    }

    pub fn workbench_delivery(&mut self, host: &Host<'_>, params: &Value) -> Result<Value> {
        let denied = "Workbench delivery unavailable";
        let grant = authorize(&self.workbench_grants, params, now()).ok_or(denied)?;
        let snapshot = host.snapshot;
        let row = target(snapshot, &grant).ok_or(denied)?;
        self.preferences = Preferences::read(&snapshot["settings"]);
        let lang = language(snapshot);
        if snapshot["mode"] != "live"
            || snapshot["settings"]["hudTools"] != true
            || !agent_on(snapshot, "codex")
            || !agent_on(snapshot, "codex-desktop")
            || self
                .closed("codex", Use::Messages, By::Remote, lang)
                .is_some()
        {
            return Err(denied.into());
        }
        let id = grant.session.as_str();
        let receipt = |r: delivery::Receipt| json!({"state":r.state,"turn":r.turn_id});
        let request = || {
            params["operation"]
                .as_str()
                .filter(|op| {
                    op.len() == 43
                        && op
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                })
                .map(|op| format!("wb-{op}"))
                .ok_or(denied)
        };
        if params["action"] == "receipt" {
            return self
                .clients
                .receipt(Provider::Codex, id, &request()?)
                .map_err(|_| denied.to_owned())?
                .map(receipt)
                .ok_or_else(|| denied.into());
        }
        let ready = matches!(row["state"].as_str(), Some("running" | "idle"))
            && codex_stopped(row).is_none()
            && delivery::codex_thread_open(&self.places.codex_data, id)
            && !self.clients.would_take_over(Provider::Codex, id)
            && self
                .reachable(
                    ("codex", id),
                    By::Remote,
                    &self.loaded(),
                    (row, snapshot),
                    lang,
                )
                .0
                == true;
        if params["action"] == "probe" {
            return Ok(json!({"ready":ready}));
        }
        if params["action"] != "send" || !ready {
            return Ok(json!({"state":"refused"}));
        }
        let text = params["text"]
            .as_str()
            .filter(|t| valid_text(t))
            .ok_or(denied)?;
        let op = request()?;
        if params["updatedAt"].as_str().is_none()
            || params["updatedAt"] != row["updatedAt"]
            || params["state"] != row["state"]
        {
            return Ok(json!({"stale":true}));
        }
        self.sync_targets(host, &[]);
        authorize(&self.workbench_grants, params, now()).ok_or(denied)?;
        self.clients
            .enqueue_workbench(id, &op, text)
            .map(receipt)
            .map_err(|_| denied.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn workbench_grant_is_scoped_revocable_and_expires() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir(&dir).unwrap();
        let secret = "a".repeat(64);
        let file = dir.join(format!("{:x}.json", Sha256::digest(secret.as_bytes())));
        let id = uuid::Uuid::new_v4().to_string();
        let params = json!({"session":id,"project":dir,"secret":secret});
        assert!(authorize(&dir, &params, 1).is_none());
        std::fs::write(
            &file,
            json!({"session":id,"project":dir,"issued":1,"expires":100}).to_string(),
        )
        .unwrap();
        let grant = authorize(&dir, &params, 1).unwrap();
        for name in ["secret", "project", "session"] {
            let mut p = params.clone();
            p[name] = json!("b".repeat(64));
            assert!(authorize(&dir, &p, 2).is_none());
        }
        assert!(authorize(&dir, &params, 0).is_none());
        assert!(authorize(&dir, &params, 100).is_none());
        let row = json!({"source":"codex","clientId":"codex-desktop","cwd":dir,"id":id});
        assert!(target(&json!({"sessions":[row]}), &grant).is_some());
        assert!(target(&json!({"sessions":[row,row]}), &grant).is_none());
        for name in ["cwd", "parentId", "archived", "clientId", "source"] {
            let mut s = row.clone();
            s[name] = json!(true);
            assert!(target(&json!({"sessions":[s]}), &grant).is_none());
        }
        std::fs::remove_file(file).unwrap();
        assert!(authorize(&dir, &params, 2).is_none());
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn workbench_text_limits_bytes() {
        assert!(valid_text("中文"));
        for s in [" \n", "\0", &"中".repeat(2731)] {
            assert!(!valid_text(s));
        }
    }
}
