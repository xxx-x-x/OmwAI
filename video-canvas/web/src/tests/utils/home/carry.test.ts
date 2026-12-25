import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
  saveCarry,
  takeCarry,
  saveInspiration,
  takeInspiration,
  needsReplacement,
} from "@/utils/home/carry";

/** 测试环境没有浏览器，用内存实现顶一个 sessionStorage */
const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};

const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");

beforeEach(() => {
  Object.defineProperty(globalThis, "sessionStorage", {
    value: memoryStorage(),
    configurable: true,
  });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "sessionStorage", original);
  else delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
});

describe("做同款带入的提示词", () => {
  test("广场提示词仅对应的回跳可取一次，不影响普通登录", () => {
    const id = saveInspiration("  修改后的主体。电影光影  ");
    expect(id).toBeTruthy();
    expect(id).not.toContain("电影光影");
    expect(takeCarry()).toBe("");
    expect(takeInspiration("other")).toBe("");
    expect(takeInspiration(id)).toBe("修改后的主体。电影光影");
    expect(takeInspiration(id)).toBe("");
    expect(saveInspiration("  ")).toBe("");
  });

  test("仅替换不同的非空草稿时需要确认", () => {
    expect(needsReplacement("旧稿", "新稿")).toBe(true);
    expect(needsReplacement(" 新稿 ", "新稿")).toBe(false);
    expect(needsReplacement("  ", "新稿")).toBe(false);
  });
  test("存进去的话只能取到一次", () => {
    saveCarry("夜晚的城市俯瞰，车流像发光的河");
    expect(takeCarry()).toBe("夜晚的城市俯瞰，车流像发光的河");
    expect(takeCarry()).toBe("");
  });

  test("首尾空白会被去掉，纯空白不记", () => {
    saveCarry("  一句话  ");
    expect(takeCarry()).toBe("一句话");
    saveCarry("   ");
    expect(takeCarry()).toBe("");
  });

  test("sessionStorage 不可用时静默降级，不抛错", () => {
    Object.defineProperty(globalThis, "sessionStorage", {
      get() {
        throw new Error("denied");
      },
      configurable: true,
    });
    expect(() => saveCarry("一句话")).not.toThrow();
    expect(saveInspiration("新稿")).toBe("");
    expect(takeInspiration("missing")).toBe("");
    expect(takeCarry()).toBe("");
  });
});
