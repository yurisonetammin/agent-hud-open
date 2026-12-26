//! Send, start and inbound delegation for enabled external adapters.
//! Built-in providers stay on `LocalClients`.
use super::*;
use deliver::{Pending, Work};
use exchanges::reason;

impl Messaging {
    pub(crate) fn adapter_owns(&self, client: &str) -> bool {
        self.adapters.as_ref().is_some_and(|hub| hub.owns(client))
    }

    pub(crate) fn adapter_sessions(&self) -> Vec<Value> {
        self.adapters
            .as_ref()
            .map(|hub| hub.sessions())
            .unwrap_or_default()
    }

    pub(crate) fn send_adapter(
        &mut self,
        caller: &Caller,
        arguments: &Value,
        host: &Host<'_>,
        extras: &[Value],
        now: i64,
        target: &Value,
    ) -> Result<Prepared> {
        let language = language(host.snapshot);
        let text = arguments["text"].as_str().ok_or("text is required")?;
        let to = target["id"].as_str().unwrap_or_default();
        let client = target["source"].as_str().unwrap_or_default();
        if same_identity((client, to), (&caller.client, &caller.session_id)) {
            return Ok(refused_as(reason::INVALID, &words::to_self(language)).into());
        }
        if let Some(why) = check_text(text, language) {
            return Ok(refused_as(reason::INVALID, &why).into());
        }
        let reply_to = arguments["reply_to"].as_str().filter(|id| !id.is_empty());
        let sender = party_any(host.snapshot, extras, &caller.client, &caller.session_id);
        let recipient = party_any(host.snapshot, extras, client, to);
        let (reachable, why) = self
            .adapters
            .as_ref()
            .map(|hub| hub.reachable(client, to))
            .unwrap_or((json!(false), "adapter hub is closed".into()));
        if reachable != json!(true) {
            return Ok(refused_as(reason::UNREACHABLE, &why).into());
        }
        let (chain, count) = self.next_pass(caller, host, None);
        if let Some(limit) = self.preferences.limit.filter(|limit| count > *limit) {
            return Ok(refused_as(reason::PASS_LIMIT, &words::limit(language, limit)).into());
        }
        let id = message_id();
        let (form, ask) = self.shape(arguments, false);
        let delivered = words::compose(
            language, form, ask, &sender, client, &id, reply_to, None, text,
        );
        let hub = self
            .adapters
            .clone()
            .ok_or_else(|| "adapter hub is closed".to_string())?;
        let message = Message {
            id: id.clone(),
            kind: Kind::Send,
            chain: chain.unwrap_or_else(|| id.clone()),
            count,
            from: sender.clone(),
            to: recipient.clone(),
            form,
            reply_to: reply_to.map(str::to_owned),
            request_id: id.clone(),
            sent_at_ms: now,
            cursor: None,
            fingerprint: transcript::fingerprint(&delivered),
            state: "queued".into(),
            reason: None,
            code: None,
            turn: None,
            answered: false,
            replied_by: None,
            steered_into: None,
            call: self.calling.clone(),
            asked: ask,
            ended_at_ms: None,
            checked: false,
            followed: false,
            follows: None,
            pick_up: ask
                && !self.adapter_owns(&caller.client)
                && Provider::parse(&caller.client).is_none(),
        };
        Ok(Prepared::Deliver(Box::new(Pending {
            work: Work::AdapterSend {
                hub,
                client: client.into(),
                session_id: to.into(),
                request_id: id.clone(),
                text: delivered,
                message_id: id,
                reply_to: reply_to.map(str::to_owned),
                require_reply: ask,
            },
            message,
            text: text.to_owned(),
            surface: caller.surface(),
            language,
            settles: reply_to.map(str::to_owned),
            plane: Some((sender, recipient, true)),
            draft: None,
            again: false,
            stopped: false,
        })))
    }

    pub(crate) fn start_adapter(
        &mut self,
        caller: &Caller,
        arguments: &Value,
        host: &Host<'_>,
        now: i64,
        client: &str,
    ) -> Result<Prepared> {
        let language = language(host.snapshot);
        let text = arguments["text"].as_str().ok_or("text is required")?;
        if let Some(why) = check_text(text, language) {
            return Ok(refused_as(reason::INVALID, &why).into());
        }
        let hub = self
            .adapters
            .clone()
            .ok_or_else(|| "adapter hub is closed".to_string())?;
        let folder = arguments["folder"].as_str().unwrap_or_default();
        if !hub.supports(client, "start")
            || !hub.supports(client, "list")
            || (!folder.is_empty()
                && !hub
                    .project_folders(client, &self.preferences.start_folders)
                    .iter()
                    .any(|f| f == folder))
        {
            return Ok(refused_as(reason::UNSUPPORTED, &words::other_client(language)).into());
        }
        let (chain, count) = self.next_pass(caller, host, None);
        if let Some(limit) = self.preferences.limit.filter(|limit| count > *limit) {
            return Ok(refused_as(reason::PASS_LIMIT, &words::limit(language, limit)).into());
        }
        let id = message_id();
        let sender = party_any(host.snapshot, &[], &caller.client, &caller.session_id);
        let message = Message {
            id: id.clone(),
            kind: Kind::Start,
            chain: chain.unwrap_or_else(|| id.clone()),
            count,
            from: sender,
            to: Party {
                client: client.into(),
                session_id: String::new(),
                title: None,
            },
            form: PromptForm::Labelled,
            reply_to: None,
            request_id: id.clone(),
            sent_at_ms: now,
            cursor: None,
            fingerprint: transcript::fingerprint(text),
            state: "queued".into(),
            reason: None,
            code: None,
            turn: None,
            answered: false,
            replied_by: None,
            steered_into: None,
            call: self.calling.clone(),
            asked: true,
            ended_at_ms: None,
            checked: false,
            followed: false,
            follows: None,
            pick_up: false,
        };
        Ok(Prepared::Deliver(Box::new(Pending {
            work: Work::AdapterStart {
                hub,
                client: client.into(),
                request_id: id,
                text: text.into(),
                folder: arguments["folder"].as_str().unwrap_or("").into(),
            },
            message,
            text: text.to_owned(),
            surface: caller.surface(),
            language,
            settles: None,
            plane: None,
            draft: None,
            again: false,
            stopped: false,
        })))
    }

    /// Turns adapter `delegate` events into ordinary `send_message` calls.
    pub fn flush_adapters(&mut self, host: &Host<'_>, now: i64) {
        let Some(hub) = self.adapters.clone() else {
            return;
        };
        for item in hub.take_inbound() {
            let caller = Caller {
                client: item.adapter_id.clone(),
                session_id: item.from_session.clone(),
                turn_id: None,
            };
            let mut arguments = json!({"text": item.text});
            if let Some(reply_to) = item.reply_to {
                arguments["reply_to"] = json!(reply_to);
            }
            if let Some(to) = item.to {
                arguments["to"] = json!(to);
            }
            let params = json!({
                "name": "send_message",
                "caller": {
                    "client": caller.client,
                    "sessionId": caller.session_id,
                    "turnId": caller.turn_id,
                },
                "arguments": arguments,
            });
            let _ = self.call(&params, host, now);
        }
    }
}
