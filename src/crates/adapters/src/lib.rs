//! External adapters: a versioned local process Agent HUD starts, talks to
//! over stdio JSON, and routes like any other client. Built-in drivers stay
//! where they are. Event plugins and manual custom-agent hooks keep their
//! own contracts; reporting an event still does not grant a sending identity.
mod catalog;
mod demo;
mod error;
mod hub;
mod ids;
mod manifest;
mod protocol;
mod registry;
mod runtime;

pub use catalog::{builtin_catalog, catalog, AgentView, CapabilityView};
pub use demo::{run_stdio as run_demo, Demo};
pub use error::{AdapterError, Code};
pub use hub::{AdapterHub, Delegate, SendOutcome, StartOutcome};
pub use ids::{is_builtin, is_custom_id, reserved};
pub use manifest::{schema_json, Manifest, PROTOCOL, SCHEMA};
pub use protocol::{Event, Request, Response};
pub use registry::{Registry, Row, Status};
