//! Only validated delegate events become messages. Other events are read separately.
use super::*;
use crate::protocol::Event;

impl AdapterHub {
    pub fn take_updates(&self, id: &str) -> Vec<Event> {
        self.collect(id);
        if !self.owns(id) {
            return Vec::new();
        }
        self.updates
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(id)
            .unwrap_or_default()
            .into_iter()
            .collect()
    }
    pub(super) fn collect(&self, id: &str) {
        let events = {
            let mut live = self.live.lock().unwrap_or_else(PoisonError::into_inner);
            match live.get_mut(id) {
                Some(Live::Process(process)) => process.take_events(),
                Some(Live::Local(demo)) => Ok(demo.take_events()),
                None => return,
            }
        };
        let events = match events {
            Ok(events) => events,
            Err(error) => {
                self.stop_live(id);
                let _ = self
                    .registry
                    .mark(id, Status::Failed, Some(error.to_string()));
                return;
            }
        };
        if events.is_empty() {
            return;
        }
        let mut delegates = Vec::new();
        for event in events {
            if event.event == "delegate" {
                delegates.push(event);
                continue;
            }
            if event.event == "disconnect" {
                self.stop_live(id);
                let _ = self
                    .registry
                    .mark(id, Status::Failed, Some("adapter disconnected".into()));
                return;
            }
            let capability = match event.event.as_str() {
                "session" => "list",
                "turn" | "message" => "history",
                "request" => "decide",
                "capability" => "list",
                _ => continue,
            };
            if self.supports(id, capability) {
                let mut all = self.updates.lock().unwrap_or_else(PoisonError::into_inner);
                let queue = all.entry(id.to_owned()).or_default();
                if queue.len() >= 128 {
                    queue.pop_front();
                }
                queue.push_back(event);
            }
        }
        if delegates.is_empty() {
            return;
        }
        let listed = self
            .call(id, "listSessions", json!({}))
            .ok()
            .and_then(|value| value["sessions"].as_array().cloned())
            .unwrap_or_default();
        let mut inbound = self.inbound.lock().unwrap_or_else(PoisonError::into_inner);
        for event in delegates {
            let required = if event.params["replyTo"].is_string() {
                "reply"
            } else {
                "send"
            };
            if !self.supports(id, required) {
                continue;
            }
            let from = event.params["fromSession"].as_str().unwrap_or_default();
            let owned = listed.iter().any(|session| session["id"] == from);
            let text = event.params["text"].as_str().unwrap_or_default();
            if !owned || from.is_empty() || text.trim().is_empty() || inbound.len() >= 256 {
                continue;
            }
            inbound.push(Delegate {
                adapter_id: id.into(),
                from_session: from.into(),
                to: event.params["to"].as_str().map(str::to_owned),
                text: text.into(),
                reply_to: event.params["replyTo"].as_str().map(str::to_owned),
            });
        }
    }
}
