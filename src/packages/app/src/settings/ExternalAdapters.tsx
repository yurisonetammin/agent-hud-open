/* Settings → Experimental: import a versioned adapter manifest, preview its
 * permissions, then approve, test, enable, disable or uninstall it. Importing
 * never starts the program. */
import { useEffect, useState } from "react";
import { useT } from "@agent-hud/ui/format-context";
import {
  Notice,
  Row,
  Section,
  type SettingsPaneProps,
} from "./SettingsPrimitives";
import { FieldRow } from "./SettingsFields";
import { SmallButton } from "./SettingsControls";

type Adapter = {
  id: string;
  name: string;
  format: "adapter";
  status?: string;
  approved?: boolean;
  version?: string;
  canRollback?: boolean;
  executable?: string;
  args?: string[];
  manifestPath?: string;
  enabled?: boolean;
  capabilities?: string[];
  permissions?: string[];
  reason?: string | null;
};

export function ExternalAdapters({
  action,
}: Pick<SettingsPaneProps, "action">) {
  const t = useT();
  const [rows, setRows] = useState<Adapter[]>([]);
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(true);
  const [tested, setTested] = useState("");
  const [error, setError] = useState("");

  async function load(params?: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setTested("");
    try {
      const listed = await action("custom_agents", params ?? {});
      if (!Array.isArray(listed)) throw Error("custom_agents");
      if (typeof params?.test === "string") setTested(params.test);
      setRows(
        listed.filter((row): row is Adapter => row?.format === "adapter"),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <Section
      title={t("External adapters")}
      subtitle={t(
        "Import a manifest, review its permissions, then enable it. Importing does not run the program.",
      )}
    >
      {rows.map((row) => (
        <Row
          key={row.id}
          title={row.name}
          subtitle={`${row.id} · ${row.version ?? ""} · ${row.status ?? ""}`}
          detail={
            <>
              <div style={{ overflowWrap: "anywhere" }}>
                {row.manifestPath}
                <br />
                {row.executable} {JSON.stringify(row.args ?? [])}
              </div>
              <div>{(row.capabilities ?? []).join(", ")}</div>
              {tested === row.id && <div>✓ {t("Test")}</div>}
              <div>{(row.permissions ?? []).join(", ")}</div>
              {row.reason && <div>{row.reason}</div>}
            </>
          }
        >
          <SmallButton
            disabled={busy || row.enabled}
            onClick={() => void load({ approve: row.id })}
          >
            {t("Approve")}
          </SmallButton>
          <SmallButton
            disabled={busy || !row.approved}
            onClick={() => void load({ test: row.id })}
          >
            {t("Test")}
          </SmallButton>
          <SmallButton
            disabled={busy || (!row.enabled && !row.approved)}
            onClick={() =>
              void load(row.enabled ? { disable: row.id } : { enable: row.id })
            }
          >
            {row.enabled ? t("Disable") : t("Enable")}
          </SmallButton>
          <SmallButton
            disabled={busy || !path.trim()}
            onClick={() => void load({ update: row.id, path: path.trim() })}
          >
            {t("Update")}
          </SmallButton>
          {row.canRollback && (
            <SmallButton
              disabled={busy}
              onClick={() => void load({ rollback: row.id })}
            >
              {t("Undo")}
            </SmallButton>
          )}
          <SmallButton
            disabled={busy}
            onClick={() => void load({ uninstall: row.id })}
          >
            {t("Uninstall")}
          </SmallButton>
        </Row>
      ))}
      <FieldRow
        label={t("Manifest path")}
        value={path}
        change={setPath}
        disabled={busy}
      />
      {error && <Notice tone="error">{error}</Notice>}
      <Row title={t("Import adapter")}>
        <SmallButton
          disabled={busy || !path.trim()}
          onClick={() => void load({ import: path.trim() })}
        >
          {t("Import")}
        </SmallButton>
      </Row>
    </Section>
  );
}
