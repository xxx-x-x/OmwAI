export const gatewayUrl = import.meta.env.VITE_OMWAI_GATEWAY_URL?.trim();
const KEY = "omwai:gateway-login";
const MAX_AGE = 10 * 60 * 1000;

/** 回跳只允许站内路径，规范化后再次排除双斜杠和登录回环。 */
export function loginDestination(next: string | null) {
  if (!next?.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  try {
    const url = new URL(next, "https://local.invalid");
    const path = decodeURIComponent(url.pathname);
    if (
      url.origin !== "https://local.invalid" ||
      /^\/(?:[\\/]|login|auth\/gateway\/callback)/i.test(path)
    )
      return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** 每次点击开启独立的 PKCE 登录，verifier 和站内目的地只保存在本标签页。 */
export async function beginGatewayLogin(
  gateway: string,
  destination: string,
  storage = sessionStorage,
) {
  const url = new URL("/omwai/authorize", gateway);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password)
    throw new Error("Invalid gateway");
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  url.searchParams.set("challenge", base64url(new Uint8Array(digest)));
  url.searchParams.set("state", state);
  storage.setItem(KEY, JSON.stringify({ verifier, state, destination, created: Date.now() }));
  return url;
}

/** 在请求发出前同步消费，避免重复兑换。错误 state 不影响正在进行的登录。 */
export function consumeGatewayLogin(
  query: URLSearchParams,
  storage = sessionStorage,
  now = Date.now(),
) {
  const pending = JSON.parse(storage.getItem(KEY) ?? "null");
  const code = query.get("code");
  if (
    !code ||
    query.getAll("code").length !== 1 ||
    query.getAll("state").length !== 1 ||
    pending?.state !== query.get("state")
  )
    throw new Error("Invalid callback");
  storage.removeItem(KEY);
  if (
    !Number.isFinite(pending.created) ||
    now < pending.created ||
    now - pending.created >= MAX_AGE ||
    !/^[\w-]{43}$/.test(pending.verifier)
  )
    throw new Error("Invalid login session");
  return {
    code,
    verifier: pending.verifier as string,
    destination: loginDestination(pending.destination),
  };
}
