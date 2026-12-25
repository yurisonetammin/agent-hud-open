//! Adapter ids live in the `custom-` namespace and never reuse a built-in
//! client, brand or split key.
use agent_hud_agents::{brand, split, ALL};

/// Whether `id` is `custom-` followed by lowercase slug parts.
pub fn is_custom_id(id: &str) -> bool {
    id.strip_prefix("custom-").is_some_and(|rest| {
        !rest.is_empty()
            && rest.len() <= 56
            && rest.split('-').all(|part| {
                !part.is_empty()
                    && part
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
            })
    })
}

/// Built-in ids an adapter must not claim, including split keys and aliases.
pub fn reserved() -> Vec<&'static str> {
    let mut ids: Vec<&'static str> = ALL.iter().map(|agent| agent.id).collect();
    ids.extend(brand::ALL.iter().map(|brand| brand.id));
    ids.extend(split::all().flatten().map(|client| client.id));
    ids.sort_unstable();
    ids.dedup();
    ids
}

pub fn is_builtin(id: &str) -> bool {
    reserved().contains(&id) || split::agent_of(id).is_some()
}

pub fn valid_name(name: &str) -> bool {
    !name.trim().is_empty() && name.chars().count() <= 80 && !name.chars().any(char::is_control)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn custom_ids_stay_in_their_namespace() {
        assert!(is_custom_id("custom-demo"));
        assert!(is_custom_id("custom-team-2"));
        for id in ["codex", "custom-", "custom-A", "custom--x", "custom-../x"] {
            assert!(!is_custom_id(id), "{id}");
        }
        assert!(is_builtin("codex"));
        assert!(is_builtin("codex-desktop"));
        assert!(is_builtin("claude-desktop"));
        assert!(!is_builtin("custom-demo"));
    }
}
