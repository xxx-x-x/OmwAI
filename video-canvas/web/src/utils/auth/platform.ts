import { gatewayUrl } from "./gateway";

/** 单独配置网关只接管登录，不改变创作服务与结算。 */
export const platformEnabled =
  !!gatewayUrl && import.meta.env.VITE_OMWAI_PLATFORM_ENABLED === "true";

/** 只链接网关的固定页面，不携带创作站点的凭据和查询参数。 */
export function platformLink(
  path:
    | "/users"
    | "/system-settings/billing/model-pricing"
    | "/channels"
    | "/models"
    | "/wallet"
    | "/usage-logs",
) {
  if (!gatewayUrl || (!platformEnabled && path !== "/users")) return undefined;
  try {
    const url = new URL(path, gatewayUrl);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}
