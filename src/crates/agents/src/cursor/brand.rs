//! Cursor as a brand: its IDE, through its hooks.
//!
//! Its hook document says a stop hook's follow-up message continues the
//! session; its terms and that document do not agree on automated use.
use crate::brand::hooked::{agents_switch, FILES};
use crate::brand::{Brand, Can::*, Engine, Fit, Fitting, Kind, Means, Sessions, Switch, Way};

/// Cursor's stop hook, on every system Agent HUD can launch it: POSIX
/// command on macOS and Linux, PowerShell on Windows. Other hook clients
/// keep the shared POSIX-only `STOP`.
static CURSOR_HOOKS: Way = Way::new(Means::Hooks, &[TurnEnd, Status]);

pub static AGENTS: Switch = agents_switch!(
    "cursor.agents",
    "Cursor",
    unclear,
    Some("https://cursor.com/docs/hooks")
);

/// Agent HUD's hooks and its HUD tools in Cursor, on every system.
const CURSOR_FITTINGS: &[Fit] = &[
    Fit::everywhere(Fitting::Hooks),
    Fit::everywhere(Fitting::Tools),
];

pub static BRAND: Brand = Brand {
    id: "cursor",
    name: "Cursor",
    engines: &[Engine {
        kind: Kind::Ide,
        id: "cursor",
        name: "Cursor",
        found: &super::DISCOVERY,
        ways: &[&CURSOR_HOOKS, &FILES],
        fittings: CURSOR_FITTINGS,
    }],
    sessions: Sessions::Apart,
    agents: Some(&AGENTS),
    quota: &["cursor"],
};
