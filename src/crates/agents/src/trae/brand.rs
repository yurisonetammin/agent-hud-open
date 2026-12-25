//! TRAE and TRAE CN as brands: each IDE, through its hooks. Their
//! conversations are sealed, so the hooks are all Agent HUD has.
//!
//! TRAE's terms forbid extracting its output automatically and do not
//! forbid sending it prompts. TRAE CN's user agreement (5.2, 2026-11-25)
//! forbids automated programs that reach its service.
use crate::brand::hooked::{agents_switch, FILES};
use crate::brand::{Brand, Can::*, Engine, Fit, Fitting, Kind, Means, Sessions, Switch, Way};

/// TRAE's stop hook, on every system whose launch contract is known:
/// POSIX command on macOS and Linux, PowerShell on Windows.
static TRAE_HOOKS: Way = Way::new(Means::Hooks, &[TurnEnd, Status]);
const TRAE_FITTINGS: &[Fit] = &[
    Fit::everywhere(Fitting::Hooks),
    Fit::everywhere(Fitting::Tools),
];

pub static AGENTS: Switch = agents_switch!("trae.agents", "TRAE", unclear, None);
pub static AGENTS_CN: Switch = agents_switch!(
    "trae-cn.agents",
    "TRAE CN",
    limited,
    Some("https://docs.trae.cn/ide_terms-of-service")
);

pub static BRAND: Brand = Brand {
    id: "trae",
    name: "TRAE",
    engines: &[Engine {
        kind: Kind::Ide,
        id: "trae",
        name: "TRAE",
        found: &super::TRAE_DISCOVERY,
        ways: &[&TRAE_HOOKS, &FILES],
        fittings: TRAE_FITTINGS,
    }],
    sessions: Sessions::Apart,
    agents: Some(&AGENTS),
    quota: &["trae"],
};
pub static BRAND_CN: Brand = Brand {
    id: "trae-cn",
    name: "TRAE CN",
    engines: &[Engine {
        kind: Kind::Ide,
        id: "trae-cn",
        name: "TRAE CN",
        found: &super::TRAE_CN_DISCOVERY,
        ways: &[&TRAE_HOOKS, &FILES],
        fittings: TRAE_FITTINGS,
    }],
    sessions: Sessions::Apart,
    agents: Some(&AGENTS_CN),
    quota: &["trae-cn"],
};
