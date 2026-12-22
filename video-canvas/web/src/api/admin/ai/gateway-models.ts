import type { ModelInfo } from "@/api/model/type";
import service from "@/utils/requests/service";

export type GatewayModel = ModelInfo & { enabled: boolean; sort: number; overridden: boolean };
export type ModelChanges = Partial<
  Pick<GatewayModel, "label" | "hint" | "vendor" | "tags" | "enabled" | "sort" | "capabilities">
>;
const endpoint = "/admin/ai/gateway-models";

export function listGatewayModels() {
  return service.get<GatewayModel[]>(endpoint);
}

export function updateGatewayModel(key: string, changes: ModelChanges | { reset: true }) {
  return service.put(`${endpoint}/${encodeURIComponent(key)}`, changes);
}
