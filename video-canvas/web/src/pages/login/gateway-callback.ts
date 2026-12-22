import { replace, type LoaderFunctionArgs } from "react-router";
import { gatewayLogin } from "@/api/auth";
import { consumeGatewayLogin } from "@/utils/auth/gateway";
import { setToken } from "@/utils/storage/token";

/** 在路由加载阶段兑换，不受组件重复挂载影响。失败时回到手动登录，避免自动重试循环。 */
export async function gatewayCallback({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  window.history.replaceState(window.history.state, "", url.pathname);
  try {
    const { code, verifier, destination } = consumeGatewayLogin(url.searchParams);
    const result = await gatewayLogin({ code, verifier }, request.signal);
    if (request.signal.aborted || !result.token || !(result.expire_at > Date.now() / 1000)) {
      throw new Error("Invalid gateway session");
    }
    setToken(result.token, result.expire_at, result.role);
    return replace(destination);
  } catch {
    return replace("/login?gatewayError=1");
  }
}
