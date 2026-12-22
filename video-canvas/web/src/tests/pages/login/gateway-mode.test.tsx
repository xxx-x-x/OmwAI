import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AuthPanel } from "@/pages/login/auth-panel";
import { platformLink } from "@/utils/auth/platform";
import { findNav, platformManaged } from "@/pages/admin/admin-nav";
import { adminTargetPath } from "@/utils/admin/assistant/change-result";

function panel(
  gateway: boolean,
  mode: "login" | "register",
  needCode = false,
  passwordLogin = true,
) {
  const noop = () => {};
  return renderToStaticMarkup(
    <AuthPanel
      mode={mode}
      config={{
        gateway,
        register_enabled: true,
        email_verify_required: needCode,
        password_login_enabled: passwordLogin,
      }}
      registerOpen
      registerClosedHint={false}
      username=""
      password=""
      loading={false}
      loginError=""
      onModeChange={noop}
      onUsernameChange={noop}
      onPasswordChange={noop}
      onSubmit={noop}
      onRegistered={noop}
      onRequireLogin={noop}
    />,
  );
}

test("网关与独立模式共用登录表单，仅独立模式可找回密码", () => {
  for (const gateway of [true, false]) {
    const markup = panel(gateway, "login");
    expect(markup).toContain('name="password"');
    expect(markup.includes("忘记密码")).toBe(!gateway);
    expect(markup).not.toContain("通过网关登录");
  }
  expect(panel(true, "login", false, false)).not.toContain('name="password"');
});

test("仅网关免验证时注册无需邮箱", () => {
  expect(panel(true, "register")).not.toContain('id="reg-email"');
  expect(panel(true, "register", true)).toContain('id="reg-code"');
  expect(panel(false, "register")).toContain('id="reg-email"');
});

test("后台入口遵循网关配置", () => {
  const local = !process.env.VITE_OMWAI_GATEWAY_URL?.trim();
  expect(platformManaged("cli")).toBe(!local);
  expect(platformManaged("cli/docs")).toBe(!local);
  expect(platformLink("/users")).toBe(
    local ? undefined : new URL("/users", process.env.VITE_OMWAI_GATEWAY_URL).href,
  );
  expect(!!findNav("/admin/agent/tokens")).toBe(local);
  expect(!!findNav("/admin/users")).toBe(local);
  expect(!!findNav("/admin/settings/register")).toBe(local);
  expect(!!adminTargetPath("user", "1")).toBe(local);
  expect(!!adminTargetPath("register_settings", "")).toBe(local);
});
