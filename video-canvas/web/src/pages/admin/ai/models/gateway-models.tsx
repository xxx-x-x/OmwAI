import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { toast } from "sonner";

import {
  listGatewayModels,
  updateGatewayModel,
  type GatewayModel,
  type ModelChanges,
} from "@/api/admin/ai/gateway-models";
import { ConfirmDialog } from "@/components/admin-ui/confirm-dialog";
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, RefreshCw, Save } from "lucide-react";
import type { ModelListItem } from "@/api/admin/ai/type.d";
import { DataPage } from "@/components/admin-ui/data-panel";
import {
  BulkActionButton,
  DataTableBulkActions,
} from "@/components/admin-ui/data-table-bulk-actions";
import {
  FormSection,
  FormSectionHeader,
  FormSectionTitle,
} from "@/components/admin-ui/form-section";
import { GLASS_PANEL } from "@/components/admin-ui/glass";
import { StatusDot, StatusLabel } from "@/components/admin-ui/status-dot";
import { Tag } from "@/components/admin-ui/tag";
import { UnderlineTab, UnderlineTabs } from "@/components/admin-ui/underline-tabs";
import { platformLink } from "@/utils/auth/platform";
import { priceLabel } from "@/utils/pricing/quote";
import { KindTag } from "../kind";
import { ModelTable } from "./model-table";
import { MODEL_TABS } from "./model-tabs";
import type { ModelTabId } from "./model-fields";
import { TestNode } from "./test-node";
import { useNodePreview } from "./use-node-preview";
import { PickerPreview, PreviewFrame } from "./model-previews";
import { FormField } from "@/components/admin-ui/form-field";
import { PageHeader, PageHeaderTitle } from "@/components/admin-ui/page-header";
import { TagInput } from "@/components/admin-ui/tag-input";
import { VendorAvatar } from "@/components/admin-ui/vendor-avatar";
import { VendorPicker } from "@/components/admin-ui/vendor-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/admin-ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useModelsStore } from "@/store/models";
import { MODEL_HINT_MAX } from "@/utils/admin/model-body";
import { useSettings } from "../../settings/use-settings";
import { ModelParamsForm } from "./model-params-form";

const endpoints: Record<string, string> = {
  text: "/v1/chat/completions",
  agent: "/v1/chat/completions",
  video: "/v1/videos",
  image: "/v1/images/generations",
  audio: "/v1/audio/speech",
};

export default function GatewayModelsPage() {
  const { t } = useTranslation("admin");
  const { data, status, reload } = useSettings(listGatewayModels);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const { kind, status: state } = filters;
  const [checked, setChecked] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const selected = data?.find((item) => item.key === params.get("model"));
  const keyword = query.trim().toLowerCase();
  const rows = (data ?? []).filter(
    (item) =>
      (!kind || item.kind === kind) &&
      (!state || item.enabled === (state === "online")) &&
      (!keyword ||
        `${item.label} ${item.key} ${item.vendor ?? ""} ${item.tags?.join(" ") ?? ""}`
          .toLowerCase()
          .includes(keyword)),
  );
  const current = Math.min(page, Math.ceil(rows.length / pageSize) || 1);
  const models = data ?? [];
  const visible = rows.slice((current - 1) * pageSize, current * pageSize);
  const items: ModelListItem[] = visible.map((item) => ({
    ...item,
    channel_name: "New API",
    plugin_name: "",
    updated_at: "",
    health: { status: item.enabled ? "online" : "offline", reason: "" },
  }));
  const selection = visible.filter((item) => checked.includes(item.key));
  const busy = saving || refreshing;
  const modelsLink = platformLink("/models");
  const online = models.filter((item) => item.enabled).length;
  function changePage(next: number) {
    setChecked([]);
    setPage(next);
  }
  function edit(key?: string) {
    const next = new URLSearchParams(params);
    if (key) next.set("model", key);
    else next.delete("model");
    setParams(next, { replace: true });
  }
  async function refresh() {
    setRefreshing(true);
    setChecked([]);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }
  async function save(targets: GatewayModel[], changes: ModelChanges | { reset: true }) {
    if (busy || !targets.length) return;
    setSaving(true);
    const failed: string[] = [];
    const kinds = new Set<string>();
    try {
      for (const item of targets) {
        try {
          await updateGatewayModel(item.key, changes);
          kinds.add(item.kind);
        } catch {
          failed.push(item.key);
        }
      }
      setChecked(selected ? [] : failed);
      if (!failed.length) {
        if (selected) edit();
        toast.success(t("storage.saved"));
      }
      const cache = useModelsStore.getState();
      for (const kind of kinds) if (cache.byKind[kind]) void cache.load(kind, true);
      if (kinds.size) await reload();
    } finally {
      setSaving(false);
    }
  }
  return (
    <DataPage>
      <PageHeader className="shrink-0 items-center">
        <PageHeaderTitle>{t("screens.channelsTitle")}</PageHeaderTitle>
      </PageHeader>
      <div className="grid gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[250px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <aside className={GLASS_PANEL + " flex min-w-0 flex-col gap-3 p-3"}>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            {t("ai.channels")}
            <Tag>1</Tag>
          </h2>
          <div className="border-primary/60 bg-primary/5 flex items-center rounded-2xl border px-2.5 py-2">
            <div className="flex-1 text-sm font-medium">
              New API
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                {t("screens.modelCount", { count: models.length })} ·{" "}
                <StatusLabel tone="success">{t("screens.enabled")}</StatusLabel>
              </div>
            </div>
            <ChevronRight className="text-muted-foreground size-4" />
          </div>
        </aside>
        <section data-slot="channel-detail" className="flex min-h-0 min-w-0 flex-col gap-5">
          <header className="space-y-2">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-semibold">New API</h2>
              <Tag tone="success">{t("screens.enabled")}</Tag>
              {modelsLink && (
                <a
                  className="text-muted-foreground hover:text-foreground ml-auto text-sm underline-offset-4 hover:underline"
                  href={modelsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("common:platform.models")}
                </a>
              )}
            </div>
            <p className="text-muted-foreground text-xs">{t("ai.gatewayModelScope")}</p>
            <div className="flex gap-2">
              <Tag tone="success">
                {t("screens.online")} · {online}
              </Tag>
              <Tag>
                {t("screens.offline")} · {models.length - online}
              </Tag>
            </div>
          </header>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold">{t("ai.modelManagement")}</h2>
              <Tag>{models.length}</Tag>
              <Button
                className="ml-auto"
                variant="outline"
                disabled={busy || status === "loading"}
                onClick={refresh}
              >
                <RefreshCw className={refreshing ? "animate-spin" : ""} />
                {t("ai.pullModels")}
              </Button>
            </div>
            <ModelTable
              gateway
              list={{
                q: query,
                setQ: (value) => {
                  setQuery(value);
                  changePage(1);
                },
                filters,
                setFilter: (key, value) => {
                  setFilters((prev) => ({ ...prev, [key]: value }));
                  changePage(1);
                },
                items,
                total: rows.length,
                state: status,
                filtering: !!(keyword || kind || state),
                reload: refresh,
                page: current,
                pageSize,
                setPage: changePage,
                setPageSize: (size) => {
                  setPageSize(size);
                  changePage(1);
                },
              }}
              selected={checked}
              onSelectedChange={setChecked}
              busyKey={null}
              disabled={busy}
              onEdit={(key) => {
                if (!busy) edit(key);
              }}
              onToggleEnabled={(key, enabled) =>
                void save(
                  visible.filter((item) => item.key === key),
                  { enabled },
                )
              }
            />
          </div>
        </section>
      </div>
      {!!selection.length && (
        <DataTableBulkActions
          count={selection.length}
          entityName={t("screens.model")}
          onClear={() => setChecked([])}
        >
          <BulkActionButton
            label={t("ai.online")}
            icon={<ArrowUpFromLine />}
            disabled={busy}
            onClick={() => void save(selection, { enabled: true })}
          />
          <BulkActionButton
            label={t("ai.offline")}
            icon={<ArrowDownToLine />}
            disabled={busy}
            onClick={() => void save(selection, { enabled: false })}
          />
        </DataTableBulkActions>
      )}
      {selected && (
        <ModelEditor
          key={selected.key}
          item={selected}
          peers={models
            .filter((m) => m.kind === selected.kind && m.enabled && m.key !== selected.key)
            .slice(0, 2)}
          saving={busy}
          close={() => edit()}
          save={(changes) => void save([selected], changes)}
        />
      )}
    </DataPage>
  );
}

function ModelEditor({
  peers,
  item,
  saving,
  close,
  save,
}: {
  item: GatewayModel;
  peers: GatewayModel[];
  saving: boolean;
  close: () => void;
  save: (changes: ModelChanges | { reset: true }) => void;
}) {
  const { t } = useTranslation("admin");
  const [changes, setChanges] = useState<ModelChanges>({});
  const [reset, setReset] = useState(false);
  const [tab, setTab] = useState<ModelTabId>("basic");
  const preview = useNodePreview();
  const draft = { ...item, ...changes };
  const patch = (next: ModelChanges) => setChanges((prev) => ({ ...prev, ...next }));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <DialogContent
        className="flex h-[min(92svh,920px)] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl"
        showCloseButton={!saving}
      >
        <div className="flex items-start gap-4 border-b px-6 py-4">
          <VendorAvatar
            vendor={draft.vendor}
            name={draft.label}
            seed={item.key}
            className="size-10 text-base"
          />
          <div className="min-w-0 flex-1 pr-8">
            <div className="flex items-center gap-2">
              <DialogTitle className="truncate text-lg font-semibold">
                {t("screens.edit")} · {draft.label}
              </DialogTitle>
              <Tag tone={draft.enabled ? "success" : "neutral"}>
                {draft.enabled && <StatusDot tone="success" />}
                {draft.enabled ? t("ai.online") : t("screens.offline")}
              </Tag>
            </div>
            <DialogDescription className="truncate">
              New API · <span className="font-mono">{item.key}</span>
            </DialogDescription>
          </div>
        </div>
        <UnderlineTabs className="overflow-x-auto shrink-0">
          {MODEL_TABS.map(({ id, label, icon: Icon }) => (
            <UnderlineTab
              key={id}
              selected={tab === id}
              onClick={() => setTab(id)}
              className="shrink-0"
            >
              <Icon />
              {label}
            </UnderlineTab>
          ))}
        </UnderlineTabs>
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <fieldset
            key={tab}
            role="tabpanel"
            disabled={saving}
            className="min-h-0 min-w-0 space-y-7 overflow-y-auto px-6 py-5"
          >
            {tab === "basic" ? (
              <>
                <FormSection>
                  <FormSectionHeader>
                    <FormSectionTitle>{t("ai.modelIdentity")}</FormSectionTitle>
                  </FormSectionHeader>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label={t("ai.displayName")} htmlFor="model-label" required>
                      <Input
                        id="model-label"
                        value={draft.label}
                        onChange={(e) => patch({ label: e.target.value })}
                      />
                    </FormField>
                    <FormField label="ID" htmlFor="model-key">
                      <Input id="model-key" className="font-mono" value={item.key} readOnly />
                    </FormField>
                    <FormField label={t("ai.modelLogo")} htmlFor="model-vendor">
                      <VendorPicker
                        id="model-vendor"
                        name={draft.label}
                        seed={item.key}
                        value={draft.vendor ?? ""}
                        onChange={(vendor) => patch({ vendor })}
                      />
                    </FormField>
                    <FormField label={t("ai.order")} htmlFor="model-sort">
                      <Input
                        type="number"
                        id="model-sort"
                        value={draft.sort}
                        onChange={(e) => patch({ sort: Number(e.target.value) })}
                      />
                    </FormField>
                  </div>
                </FormSection>
                <FormSection>
                  <FormSectionHeader>
                    <FormSectionTitle>{t("ai.capabilitiesProtocol")}</FormSectionTitle>
                  </FormSectionHeader>
                  <div className="space-y-4">
                    <FormField label={t("screens.capability")}>
                      <div>
                        <KindTag kind={item.kind} />
                      </div>
                    </FormField>
                    <FormField label={t("screens.protocol")}>
                      <div className="grid items-start gap-4 sm:grid-cols-2">
                        <div className="border-primary/60 bg-primary/5 rounded-xl border p-3 text-sm font-semibold">
                          New API
                          {endpoints[item.kind] && (
                            <div className="text-muted-foreground mt-1 font-mono text-xs font-normal">
                              POST {endpoints[item.kind]}
                            </div>
                          )}
                        </div>
                        <div className="bg-muted/40 space-y-3 rounded-xl border p-3 text-sm">
                          <b>{t("ai.openaiCompatible")}</b>
                          <p className="text-muted-foreground text-xs leading-relaxed">
                            {t("ai.gatewayModelScope")}
                          </p>
                          <Tag>New API</Tag>
                        </div>
                      </div>
                    </FormField>
                  </div>
                </FormSection>
                <FormSection>
                  <FormSectionHeader>
                    <FormSectionTitle>{t("ai.displayInfo")}</FormSectionTitle>
                  </FormSectionHeader>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label={t("ai.modelDescription")}
                      htmlFor="model-hint"
                      className="sm:col-span-2"
                    >
                      <Textarea
                        id="model-hint"
                        maxLength={MODEL_HINT_MAX}
                        value={draft.hint ?? ""}
                        onChange={(e) => patch({ hint: e.target.value })}
                      />
                    </FormField>
                    <FormField
                      label={t("ai.displayTags")}
                      htmlFor="model-tags"
                      className="sm:col-span-2"
                    >
                      <TagInput
                        id="model-tags"
                        value={draft.tags ?? []}
                        onChange={(tags) => patch({ tags })}
                      />
                    </FormField>
                  </div>
                </FormSection>
              </>
            ) : tab === "params" ? (
              <ModelParamsForm
                gateway
                body={draft}
                issues={[]}
                warnings={[]}
                onChange={(mutate) => {
                  const next = mutate(draft);
                  if (next)
                    patch({ capabilities: next.capabilities as GatewayModel["capabilities"] });
                }}
              />
            ) : (
              <FormSection>
                <FormSectionHeader>
                  <FormSectionTitle>{t("ai.billingMethod")}</FormSectionTitle>
                </FormSectionHeader>
                <div className="flex items-center gap-3 text-sm">
                  {draft.pricing?.billing && <Tag>{t(`ai.billing.${draft.pricing.billing}`)}</Tag>}
                  {priceLabel(draft.pricing)}
                </div>
                <p className="text-muted-foreground text-sm">{t("ai.gatewayModelScope")}</p>
              </FormSection>
            )}
          </fieldset>
          <aside className="bg-muted/20 hidden min-h-0 overflow-y-auto border-l p-5 lg:block">
            {tab === "params" ? (
              <PreviewFrame title={t("ai.capabilitiesProtocol")}>
                <TestNode
                  modelKey={item.key}
                  vendor={draft.vendor}
                  label={draft.label}
                  kind={draft.kind}
                  caps={draft.capabilities}
                  params={preview.testParams}
                  assets={preview.testAssets}
                  errors={{}}
                  showErrors={false}
                  onChange={preview.setTestParam}
                  onAddRef={preview.addTestRef}
                  onRemoveRef={preview.removeTestRef}
                />
              </PreviewFrame>
            ) : (
              <PickerPreview
                modelKey={item.key}
                label={draft.label}
                kind={item.kind}
                vendor={draft.vendor ?? ""}
                tags={draft.tags ?? []}
                hint={draft.hint ?? ""}
                price={priceLabel(draft.pricing)}
                peers={peers}
              />
            )}
          </aside>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t px-6 py-3.5">
          <label className="mr-auto flex items-center gap-2.5 text-sm">
            <Switch
              id="model-enabled"
              disabled={saving}
              checked={draft.enabled}
              onCheckedChange={(enabled) => patch({ enabled })}
            />
            {draft.enabled ? t("ai.online") : t("screens.offline")}
          </label>
          {item.overridden && (
            <Button variant="outline" disabled={saving} onClick={() => setReset(true)}>
              {t("ai.restoreGateway")}
            </Button>
          )}
          <Button variant="ghost" disabled={saving} onClick={close}>
            {t("shared.cancel")}
          </Button>
          <Button
            disabled={
              saving ||
              !draft.label.trim() ||
              !Number.isInteger(draft.sort) ||
              !Object.keys(changes).length
            }
            onClick={() => save(changes)}
          >
            <Save />
            {t("screens.save")}
          </Button>
        </div>
        <ConfirmDialog
          open={reset}
          title={t("ai.restoreGateway")}
          description={t("ai.restoreGatewayDescription")}
          busy={saving}
          onCancel={() => setReset(false)}
          onConfirm={() => save({ reset: true })}
        />
      </DialogContent>
    </Dialog>
  );
}
