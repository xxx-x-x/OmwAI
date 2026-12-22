import { expect, test } from "bun:test";
import { MemoryRouter } from "react-router";
import { installStaticMotionDom } from "@/tests/helpers/dom";
import instance from "@/utils/requests/request";
import { getToken } from "@/utils/storage/token";

for (const [gateway, email] of [
  [true, false],
  [true, true],
  [false, true],
]) {
  test(`注册与登录在原表单完成（网关：${gateway}，邮箱验证：${email}）`, async () => {
    const dom = await installStaticMotionDom();
    const original = instance.defaults.adapter;
    const calls: unknown[] = [];
    let token = 0;
    Object.assign(window, {
      turnstile: {
        render: (_: HTMLElement, options: { callback: (value: string) => void }) => {
          options.callback(`captcha-${++token}`);
          return String(token);
        },
        remove: () => {},
      },
    });
    const session = {
      token: "session",
      expire_at: Math.floor(Date.now() / 1000) + 600,
      role: "user",
    };
    const results: Record<string, unknown> = {
      "/auth/config": {
        gateway,
        register_enabled: true,
        password_login_enabled: true,
        email_verify_required: email,
        turnstile_site_key: gateway && email ? "test" : "",
      },
      "/auth/register": session,
      "/auth/gateway/register/code": null,
      "/auth/gateway/register": email ? { registered: true } : session,
      "/auth/login": { challenge_id: "id", methods: ["2fa"] },
      "/auth/login/verify": session,
    };
    let unmount: (() => Promise<void>) | undefined;
    try {
      instance.defaults.adapter = async (config) => {
        if (config.method === "post") calls.push([config.url, JSON.parse(config.data)]);
        return {
          config,
          status: 200,
          statusText: "OK",
          headers: {},
          data: { code: 0, msg: "", data: results[config.url!] ?? null },
        };
      };
      const Login = (await import("@/pages/login")).default;
      const view = await dom.mount(
        <MemoryRouter initialEntries={["/login?tab=register"]}>
          <Login />
        </MemoryRouter>,
      );
      unmount = view.unmount;
      const query = (selector: string) => view.container.querySelector(selector);
      const type = (id: string, value: string) => dom.type(query(`#${id}`), value);
      const submit = () => dom.click(query('[role="dialog"] button[type="submit"]'));
      const password = "a".repeat(gateway ? 100 : 10);
      await type("reg-username", gateway ? "ab" : "abc");
      await type("reg-password", password);
      await type("reg-confirm", password);
      if (email) {
        await type("reg-email", "a@example.com");
        await dom.click(query("#reg-code + button"));
        await type("reg-code", gateway ? "a1b2c3" : "123456");
      }
      await submit();
      if (!gateway) {
        expect(calls).toEqual([
          ["/auth/register/code", { email: "a@example.com" }],
          ["/auth/register", { username: "abc", password, email: "a@example.com", code: "123456" }],
        ]);
      } else if (!email) {
        expect(calls).toEqual([["/auth/gateway/register", { username: "ab", password }]]);
      } else {
        expect(getToken()).toBeFalsy();
        await type("password", password);
        await submit();
        expect(getToken()).toBeFalsy();
        await type("two-factor", "012345");
        await submit();
        expect(calls).toEqual([
          ["/auth/gateway/register/code", { email: "a@example.com", turnstile: "captcha-1" }],
          [
            "/auth/gateway/register",
            {
              username: "ab",
              password,
              email: "a@example.com",
              code: "a1b2c3",
              turnstile: "captcha-2",
            },
          ],
          ["/auth/login", { username: "ab", password, turnstile: "captcha-3" }],
          ["/auth/login/verify", { challenge_id: "id", method: "2fa", code: "012345" }],
        ]);
      }
      expect(getToken()).toBe("session");
    } finally {
      await unmount?.();
      instance.defaults.adapter = original;
      dom.restore();
    }
  });
}
