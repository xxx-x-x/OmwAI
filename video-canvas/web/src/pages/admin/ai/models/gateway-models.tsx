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
import { DataTablePagination } from "@/components/admin-ui/data-table-pagination";
import { FormField } from "@/components/admin-ui/form-field";
import { OptionSelect } from "@/components/admin-ui/option-select";
import { PageHeader, PageHeaderActions, PageHeaderTitle } from "@/components/admin-ui/page-header";
import { TagInput } from "@/components/admin-ui/tag-input";
import { VendorAvatar } from "@/components/admin-ui/vendor-avatar";
import { VendorPicker } from "@/components/admin-ui/vendor-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useModelsStore } from "@/store/models";
import { MODEL_HINT_MAX, MODEL_KINDS } from "@/utils/admin/model-body";
import { SettingsError, SettingsSkeleton } from "../../settings/settings-state";
import { useSettings } from "../../settings/use-settings";
import { ModelParamsForm } from "./model-params-form";

export default function GatewayModelsPage() {
  const { t } = useTranslation("admin");
  const { data, status, reload } = useSettings(listGatewayModels);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [state, setState] = useState("");
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const selected = data?.find((item) => item.key === params.get("model"));
  const keyword = query.trim().toLowerCase();
  const rows = data?.filter(
    (item) =>
      (!kind || item.kind === kind) &&
      (!state || item.enabled === (state === "on")) &&
      (!keyword ||
        `${item.label} ${item.key} ${item.vendor ?? ""} ${item.tags?.join(" ") ?? ""}`
          .toLowerCase()
          .includes(keyword)),
  );
  const current = Math.min(page, Math.ceil((rows?.length ?? 0) / pageSize) || 1);
  const close = () => setParams({}, { replace: true });
  async function save(item: GatewayModel, changes: ModelChanges | { reset: true }) {
    if (saving) return;
    setSaving(true);
    try {
      await updateGatewayModel(item.key, changes);
      if (selected) close();
      toast.success(t("storage.saved"));
      const cache = useModelsStore.getState();
      if (cache.byKind[item.kind]) void cache.load(item.kind, true);
      await reload();
    } catch {
      // 请求层提示错误，保留草稿供重试。
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="h-full overflow-y-auto">
      <main className="px-4 py-6 lg:px-6">
        <PageHeader>
          <PageHeaderTitle>{t("ai.modelManagement")}</PageHeaderTitle>
          <PageHeaderActions>
            <Button variant="outline" disabled={saving} onClick={reload}>
              {t("screens.refresh")}
            </Button>
          </PageHeaderActions>
        </PageHeader>
        <p className="text-muted-foreground mb-4 text-sm">{t("ai.gatewayModelScope")}</p>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Input
            className="min-w-48 flex-1"
            aria-label={t("ai.searchModel")}
            placeholder={t("ai.searchModel")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
          <OptionSelect
            className="w-auto"
            aria-label={t("ai.filterByCapability")}
            value={kind}
            onValueChange={(value) => {
              setKind(value);
              setPage(1);
            }}
            options={[
              { value: "", label: t("ai.filterByCapability") },
              ...[...MODEL_KINDS, "agent"].map((value) => ({
                value,
                label: t(`screens.${value}`),
              })),
            ]}
          />
          <OptionSelect
            className="w-auto"
            aria-label={t("ai.filterByStatus")}
            value={state}
            onValueChange={(value) => {
              setState(value);
              setPage(1);
            }}
            options={[
              { value: "", label: t("ai.filterByStatus") },
              { value: "on", label: t("ai.online") },
              { value: "off", label: t("ai.offline") },
            ]}
          />
        </div>
        {status === "loading" && <SettingsSkeleton />}
        {status === "error" && <SettingsError onRetry={reload} />}
        {rows?.length === 0 && (
          <p className="text-muted-foreground p-8 text-center">{t("ai.noMatchingModels")}</p>
        )}
        {!!rows?.length && (
          <ul className="bg-card divide-y rounded-xl border">
            {rows.slice((current - 1) * pageSize, current * pageSize).map((item) => (
              <li key={item.key} className="flex items-center gap-3 p-3 text-sm">
                <VendorAvatar vendor={item.vendor} name={item.label} seed={item.key} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{item.label}</div>
                  <div title={item.key} className="text-muted-foreground truncate text-xs">
                    {item.key}
                  </div>
                </div>
                <span className="text-muted-foreground">
                  {t(`screens.${item.kind}`, { defaultValue: item.kind })}
                </span>
                <label className="flex items-center gap-2">
                  <span className="hidden sm:inline">
                    {item.enabled ? t("ai.online") : t("ai.offline")}
                  </span>
                  <Switch
                    aria-label={`${item.label} · ${t("ai.online")}`}
                    checked={item.enabled}
                    disabled={saving}
                    onCheckedChange={(enabled) => void save(item, { enabled })}
                  />
                </label>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => setParams({ model: item.key }, { replace: true })}
                >
                  {t("screens.edit")}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {!!rows?.length && (
          <DataTablePagination
            className="mt-4"
            page={current}
            pageSize={pageSize}
            total={rows.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
        {selected && (
          <ModelEditor
            key={selected.key}
            item={selected}
            saving={saving}
            close={close}
            save={(changes) => void save(selected, changes)}
          />
        )}
      </main>
    </div>
  );
}

function ModelEditor({
  item,
  saving,
  close,
  save,
}: {
  item: GatewayModel;
  saving: boolean;
  close: () => void;
  save: (changes: ModelChanges | { reset: true }) => void;
}) {
  const { t } = useTranslation("admin");
  const [changes, setChanges] = useState<ModelChanges>({});
  const [reset, setReset] = useState(false);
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
        className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-3xl"
        showCloseButton={!saving}
      >
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{item.label}</DialogTitle>
          <DialogDescription className="break-all">{item.key}</DialogDescription>
        </DialogHeader>
        <fieldset disabled={saving} className="min-w-0 space-y-5 overflow-y-auto px-1 py-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t("ai.displayName")} htmlFor="model-label" required>
              <Input
                id="model-label"
                value={draft.label}
                onChange={(e) => patch({ label: e.target.value })}
              />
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
            <FormField label={t("ai.online")} htmlFor="model-enabled">
              <Switch
                id="model-enabled"
                checked={draft.enabled}
                onCheckedChange={(enabled) => patch({ enabled })}
              />
            </FormField>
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
            <FormField label={t("ai.displayTags")} htmlFor="model-tags" className="sm:col-span-2">
              <TagInput
                id="model-tags"
                value={draft.tags ?? []}
                onChange={(tags) => patch({ tags })}
              />
            </FormField>
          </div>
          <ModelParamsForm
            gateway
            body={draft}
            issues={[]}
            warnings={[]}
            onChange={(mutate) => {
              const next = mutate(draft);
              if (next) patch({ capabilities: next.capabilities as GatewayModel["capabilities"] });
            }}
          />
        </fieldset>
        <DialogFooter>
          {item.overridden && (
            <Button
              className="sm:mr-auto"
              variant="outline"
              disabled={saving}
              onClick={() => setReset(true)}
            >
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
            {t("screens.save")}
          </Button>
        </DialogFooter>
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
