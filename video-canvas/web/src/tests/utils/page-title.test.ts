import { describe, expect, test } from "bun:test";

import { useBranding, defaultBranding } from "@/store/branding";

import {
  adminPageTitle,
  canvasPageTitle,
  formatPageTitle,
  homePageTitle,
} from "@/utils/page-title";

describe("浏览器标签页标题", () => {
  test("首页灵感广场面板显示栏目标题", () => {
    expect(homePageTitle("/inspiration/explore")).toBe(formatPageTitle("灵感广场"));
  });

  test("自定义标题优先，未填写时用品牌名，重置后恢复默认", () => {
    try {
      useBranding.setState({ name: "OmwAI" });
      expect(homePageTitle("/")).toBe("OmwAI");
      useBranding.setState({ title: "创作空间" });
      expect(canvasPageTitle("短片")).toBe("短片 - 创作空间");
    } finally {
      useBranding.setState(defaultBranding);
    }
    expect(homePageTitle("/")).toBe("连镜");
  });
  test("多段用 - 连接，末尾固定是应用名，空段被忽略", () => {
    expect(formatPageTitle("模型渠道", "后台管理")).toBe("模型渠道 - 后台管理 - 连镜");
    expect(formatPageTitle(undefined, "", "登录")).toBe("登录 - 连镜");
    expect(formatPageTitle()).toBe("连镜");
  });

  test("后台：当前页名称 + 后台管理；不认识的路径只显示后台管理", () => {
    expect(adminPageTitle("/admin/ai/channels")).toBe("模型渠道 - 后台管理 - 连镜");
    expect(adminPageTitle("/admin/settings/version")).toBe("版本与升级 - 后台管理 - 连镜");
    expect(adminPageTitle("/admin/settings/branding")).toBe("品牌设置 - 后台管理 - 连镜");
    expect(adminPageTitle("/admin/whatever")).toBe("后台管理 - 连镜");
  });

  test("画布：显示画布名称，没起名时用「未命名画布」", () => {
    expect(canvasPageTitle("春日短片")).toBe("春日短片 - 连镜");
    expect(canvasPageTitle("  ")).toBe("未命名画布 - 连镜");
  });

  test("首页各页面", () => {
    expect(homePageTitle("/")).toBe("连镜");
    expect(homePageTitle("/canvases")).toBe("作品 - 连镜");
    expect(homePageTitle("/assets")).toBe("资产 - 连镜");
    expect(homePageTitle("/profile")).toBe("个人资料 - 连镜");
    expect(homePageTitle("/conversations/12")).toBe("对话 - 连镜");
    expect(homePageTitle("/marketing/a1b2")).toBe("营销工作室 - 连镜");
    expect(homePageTitle("/game")).toBe("游戏工作室 - 连镜");
    expect(homePageTitle("/editing")).toBe("剪辑工作室 - 连镜");
    expect(homePageTitle("/sound")).toBe("音效工作室 - 连镜");
  });
});
