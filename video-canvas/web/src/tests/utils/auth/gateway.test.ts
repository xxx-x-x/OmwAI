import { expect, test } from "bun:test";
import { JSDOM } from "jsdom";
import { beginGatewayLogin, consumeGatewayLogin, loginDestination } from "@/utils/auth/gateway";

const storage = new JSDOM("", { url: "https://app.example" }).window.sessionStorage;

test("网关只收到挑战和状态，正确回调只能消费一次", async () => {
  const url = await beginGatewayLogin("https://gateway.example", "/cli/authorize?code=a", storage);
  expect(url.pathname).toBe("/omwai/authorize");
  const state = url.searchParams.get("state")!;
  expect(state).toMatch(/^[\w-]{43}$/);
  const query = new URLSearchParams({ code: "abc", state });
  expect(() =>
    consumeGatewayLogin(new URLSearchParams({ code: "abc", state: "wrong" }), storage),
  ).toThrow();
  const { verifier, destination, code } = consumeGatewayLogin(query, storage);
  expect(code).toBe("abc");
  expect(destination).toBe("/cli/authorize?code=a");
  expect(url.href).not.toContain(verifier);
  expect(url.searchParams.get("challenge")).toBe(
    new Bun.CryptoHasher("sha256").update(verifier).digest("base64url"),
  );
  expect(() => consumeGatewayLogin(query, storage)).toThrow();
});

test("过期或重复参数不允许兑换", async () => {
  const url = await beginGatewayLogin("https://gateway.example", "/", storage);
  const query = new URLSearchParams({ code: "abc", state: url.searchParams.get("state")! });
  expect(() => consumeGatewayLogin(new URLSearchParams(`${query}&state=x`), storage)).toThrow();
  expect(() => consumeGatewayLogin(query, storage, Date.now() + 3600000)).toThrow();
});

test("拒绝站外、歧义路径和登录回环", () => {
  for (const target of [
    "//evil.example",
    "/\\evil.example",
    "/a/..//evil.example",
    "/login",
    "/auth/gateway/callback",
    "/a/../LOGIN",
    "/%6cogin",
  ]) {
    expect(loginDestination(target)).toBe("/");
  }
});
