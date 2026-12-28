use super::{key, read, HookEvent, Path};
use serde_json::{json, Value};

// A single Stop may both finish one delivery and start the next. Keep the
// completed IDs on the Stop, independent of the new running observation.
pub(super) fn carry(directory: &Path, next: &mut HookEvent, old: Option<&HookEvent>) {
    let Some(fields) = next.data.as_object_mut() else {
        return;
    };
    fields.remove("completedDeliveries");
    fields.remove("handoff");
    let Some(old) = old.filter(|old| {
        old.source == next.source && old.session_id == next.session_id && old.kind == next.kind
    }) else {
        return;
    };
    if next.kind == "session-observation" {
        // Only a tool heartbeat may replace a handoff within the same turn.
        // A fresh user prompt always breaks the association.
        if next.data["postToolUse"] == true {
            if let Some(id) = old.data["delivered"].as_str() {
                next.data["handoff"] = json!({"id":id,"at":old.at_ms});
            } else if old.data["handoff"].is_object() {
                next.data["handoff"] = old.data["handoff"].clone();
            }
        }
        return;
    }
    let Some(count @ 1..=4) = next.data["loopCount"].as_u64() else {
        return;
    };
    if next.data["stopHookActive"] != true
        || old.data["loopCount"] != count - 1
        || next.at_ms <= old.at_ms
        || next.at_ms.saturating_sub(old.at_ms) > 7_200_000
    {
        return;
    }
    let mut ids: Vec<_> = old.data["completedDeliveries"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|id| id.len() <= 128)
        .take(3)
        .map(String::from)
        .collect();
    let observation = HookEvent {
        kind: "session-observation".into(),
        ..next.clone()
    };
    if let Some((seen, _)) = read(&directory.join(format!("{}.json", key(&observation)))) {
        let handoff = &seen.data["handoff"];
        let delivery = seen.data["delivered"]
            .as_str()
            .map(|id| (id, seen.at_ms))
            .or_else(|| Some((handoff["id"].as_str()?, handoff["at"].as_i64()?)));
        if let Some((id, _)) = delivery.filter(|(id, at)| {
            seen.source == next.source
                && seen.session_id == next.session_id
                && seen.kind == observation.kind
                && seen.at_ms <= next.at_ms
                && *at == old.at_ms.saturating_add(1)
                && *at <= seen.at_ms
                && !id.is_empty()
                && id.len() <= 128
        }) {
            ids.push(id.to_owned());
        }
    }
    if !ids.is_empty() {
        next.data["completedDeliveries"] = json!(ids);
    }
}
