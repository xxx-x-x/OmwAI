import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { toast } from "sonner";

import { getAgentConfig, updateAgentConfig } from "@/api/admin/agent-config";
import type { AgentConfigDto } from "@/api/admin/agent-config/type";
import { FormField } from "@/components/admin-ui/form-field";
import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { OptionSelect } from "@/components/admin-ui/option-select";
import {
  PageHeader,
  PageHeaderHeading,
  PageHeaderTitle,
  PageHeaderActions,
} from "@/components/admin-ui/page-header";
import { ToggleChip } from "@/components/admin-ui/toggle-chip";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SettingsError, SettingsSkeleton } from "./settings/settings-state";
import { useSettings } from "./settings/use-settings";

const PROMPT_LIMIT = 4000;

export default function AgentConfigPage() {
  const { t } = useTranslation("admin");
  const { data, status, reload } = useSettings(getAgentConfig);
  const link = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <div className="h-full overflow-y-auto">
      <main className="px-4 py-6 lg:px-6">
        <PageHeader>
          <PageHeaderHeading>
            <PageHeaderTitle>{t("nav.agentConfig")}</PageHeaderTitle>
          </PageHeaderHeading>
          <PageHeaderActions>
            <Link className={link} to="/admin/agent/skills">
              {t("nav.skills")}
            </Link>
            <Link className={link} to="/admin/agent/runs">
              {t("nav.runs")}
            </Link>
          </PageHeaderActions>
        </PageHeader>
        {status === "loading" && <SettingsSkeleton />}
        {status === "error" && <SettingsError onRetry={reload} />}
        {data && <AgentConfigForm initial={data} />}
      </main>
    </div>
  );
}

function AgentConfigForm({ initial }: { initial: AgentConfigDto }) {
  const { t } = useTranslation("admin");
  const [config, setConfig] = useState(initial);
  const [restricted, setRestricted] = useState(initial.allowedModels.length > 0);
  const [saving, setSaving] = useState(false);
  const { enabled, defaultModel, allowedModels, systemPrompt, models } = config;
  const patch = (changes: Partial<AgentConfigDto>) =>
    setConfig((prev) => ({ ...prev, ...changes }));
  const selected = new Set(allowedModels);
  const invalid = restricted && !selected.size;
  const catalog = new Map(models.map(({ key, name }) => [key, name || key]));
  for (const key of [...allowedModels, defaultModel]) {
    if (key && !catalog.has(key)) catalog.set(key, t("agentConfig.missing", { key }));
  }
  const options = [...catalog].map(([value, label]) => ({ value, label }));
  const chooseScope = (subset: boolean) => {
    if (subset && defaultModel && !selected.has(defaultModel))
      patch({ allowedModels: [...allowedModels, defaultModel] });
    setRestricted(subset);
  };
  const toggle = (key: string) => {
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    patch({
      allowedModels: [...selected],
      defaultModel: selected.has(defaultModel) ? defaultModel : "",
    });
  };
  const save = async () => {
    if (saving || invalid) return;
    setSaving(true);
    try {
      const next = await updateAgentConfig({
        enabled,
        systemPrompt,
        allowedModels: restricted ? allowedModels : [],
        defaultModel: !restricted || selected.has(defaultModel) ? defaultModel : "",
      });
      setConfig(next);
      setRestricted(next.allowedModels.length > 0);
      toast.success(t("agentConfig.saved"));
    } catch {
      /** 全局请求层已提示，保留表单供重试。 */
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card className={GLASS_PANEL}>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <label className="text-sm font-medium" htmlFor="agent-enabled">
            {t("agentConfig.enabled")}
          </label>
          <Switch
            id="agent-enabled"
            checked={enabled}
            disabled={saving}
            onCheckedChange={(checked) => patch({ enabled: checked })}
          />
        </div>
        <FormField
          label={t("agentConfig.allowed")}
          error={invalid ? t("agentConfig.required") : undefined}
        >
          <div className="flex gap-2">
            <ToggleChip pressed={!restricted} disabled={saving} onClick={() => chooseScope(false)}>
              {t("agentConfig.all")}
            </ToggleChip>
            <ToggleChip pressed={restricted} disabled={saving} onClick={() => chooseScope(true)}>
              {t("agentConfig.subset")}
            </ToggleChip>
          </div>
          {restricted && (
            <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto py-1">
              {options.map(({ value, label }) => (
                <ToggleChip
                  className="max-w-full"
                  key={value}
                  pressed={selected.has(value)}
                  disabled={saving}
                  onClick={() => toggle(value)}
                >
                  <span className="truncate" title={value}>
                    {label}
                  </span>
                </ToggleChip>
              ))}
            </div>
          )}
          {!models.length && (
            <p className="text-muted-foreground text-sm">{t("agentConfig.empty")}</p>
          )}
        </FormField>
        <FormField label={t("agentConfig.default")} htmlFor="agent-default">
          <OptionSelect
            id="agent-default"
            disabled={saving}
            value={defaultModel}
            onValueChange={(value) => patch({ defaultModel: value })}
            options={[
              { value: "", label: t("agentConfig.auto") },
              ...options.filter((o) => !restricted || selected.has(o.value)),
            ]}
          />
        </FormField>
        <FormField label={t("agentConfig.prompt")} htmlFor="agent-prompt">
          <Textarea
            className="min-h-32 max-h-80 overflow-y-auto"
            id="agent-prompt"
            value={systemPrompt}
            disabled={saving}
            onChange={(event) =>
              patch({
                systemPrompt: Array.from(event.target.value).slice(0, PROMPT_LIMIT).join(""),
              })
            }
          />
          <span className="text-muted-foreground self-end text-xs tabular-nums">
            {Array.from(systemPrompt).length} / {PROMPT_LIMIT}
          </span>
        </FormField>
      </CardContent>
      <CardFooter className="justify-end">
        <Button disabled={saving || invalid} onClick={save}>
          {saving && <Loader2 className="animate-spin" />}
          {t("agentConfig.save")}
        </Button>
      </CardFooter>
    </Card>
  );
}
