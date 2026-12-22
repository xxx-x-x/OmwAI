import { expect, test } from "bun:test";
import { createMemoryRouter } from "react-router";
import { gatewayCallback } from "@/pages/login/gateway-callback";
import { installDom } from "@/tests/helpers/dom";
import { beginGatewayLogin } from "@/utils/auth/gateway";
import instance from "@/utils/requests/request";
import { getRole, getToken } from "@/utils/storage/token";

test("回调仅兑换一次，恢复本地身份和原路径，重放不发请求", async () => {
  const dom = await installDom();
  const original = instance.defaults.adapter;
  const requests: unknown[] = [];
  const callback = "/auth/gateway/callback";
  const router = createMemoryRouter([{ path: callback, loader: gatewayCallback }, { path: "*" }]);
  try {
    instance.defaults.adapter = async (config) => {
      requests.push([config.method, config.url, JSON.parse(config.data)]);
      return {
        config,
        status: 200,
        statusText: "OK",
        headers: {},
        data: {
          code: 0,
          msg: "",
          data: { token: "session", expire_at: Math.floor(Date.now() / 1000) + 600, role: "admin" },
        },
      };
    };
    const url = await beginGatewayLogin("https://gateway.example", "/canvas/123?q=x");
    const path = `${callback}?code=one&state=${url.searchParams.get("state")}`;
    await router.navigate(path);
    expect(router.state.location.pathname).toBe("/canvas/123");
    expect(router.state.location.search).toBe("?q=x");
    expect(getToken()).toBe("session");
    expect(getRole()).toBe("admin");
    await router.navigate(path);
    expect(router.state.location.pathname).toBe("/login");
    expect(requests).toEqual([
      ["post", "/auth/gateway", { code: "one", verifier: expect.stringMatching(/^[\w-]{43}$/) }],
    ]);
  } finally {
    router.dispose();
    instance.defaults.adapter = original;
    dom.restore();
  }
});
