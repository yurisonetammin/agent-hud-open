use super::*;
use std::{collections::HashMap, fs};

#[test]
fn cursor_windows_hooks_install_beside_foreign_handlers_and_come_out_alone() {
    let temp = tempfile::tempdir().unwrap();
    let home = temp.path().join("home");
    fs::create_dir_all(home.join(".cursor")).unwrap();
    let executable = temp.path().join("Agent HUD.exe");
    crate::os::stand_in_executable(&executable).unwrap();
    let context = InstallContext {
        home: home.clone(),
        environment: HashMap::new(),
        canonical_executable: Some(executable.clone()),
        executable: executable.clone(),
    };
    let path = home.join(".cursor/hooks.json");
    fs::write(
        &path,
        r#"{
  "version": 1,
  "hooks": {
    "stop": [{"command": "& 'E:\\tools\\keep.py'", "timeout": 2}]
  }
}"#,
    )
    .unwrap();
    let plan = install_plans(&context, "cursor", "--completion-hook", true)
        .into_iter()
        .next()
        .unwrap()
        .unwrap();
    assert!(plan.changed);
    assert!(apply_plan(&plan).unwrap());
    let installed: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    let stop = installed["hooks"]["stop"].as_array().unwrap();
    assert_eq!(stop[0]["command"], "& 'E:\\tools\\keep.py'");
    let ours = stop
        .iter()
        .find(|handler| {
            handler["command"]
                .as_str()
                .is_some_and(|command| command.ends_with(" --completion-hook cursor"))
        })
        .expect("Agent HUD's Cursor stop hook");
    assert!(ours["command"].as_str().unwrap().starts_with("& '"));
    assert!(installed["hooks"]["beforeSubmitPrompt"].is_array());
    let again = install_plans(&context, "cursor", "--completion-hook", true)
        .into_iter()
        .next()
        .unwrap()
        .unwrap();
    assert!(!again.changed);
    let removal = install_plans(&context, "cursor", "--completion-hook", false)
        .into_iter()
        .next()
        .unwrap()
        .unwrap();
    assert!(apply_plan(&removal).unwrap());
    let removed: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    assert_eq!(
        removed["hooks"]["stop"],
        json!([{"command": "& 'E:\\tools\\keep.py'", "timeout": 2}])
    );
    assert!(removed["hooks"].get("beforeSubmitPrompt").is_none());
}

#[test]
fn cursor_windows_hooks_refuse_a_transient_target_executable() {
    let temp = tempfile::tempdir().unwrap();
    let home = temp.path().join("home");
    fs::create_dir_all(&home).unwrap();
    let executable = temp.path().join("target").join("Agent HUD.exe");
    fs::create_dir_all(executable.parent().unwrap()).unwrap();
    crate::os::stand_in_executable(&executable).unwrap();
    let context = InstallContext {
        home,
        environment: HashMap::new(),
        canonical_executable: Some(executable.clone()),
        executable,
    };
    let error = match install_plans(&context, "cursor", "--completion-hook", true)
        .into_iter()
        .next()
        .unwrap()
    {
        Ok(_) => panic!("a target executable must not install Cursor hooks"),
        Err(error) => error,
    };
    assert!(
        error.contains("target") || error.contains("fixed"),
        "{error}"
    );
}
