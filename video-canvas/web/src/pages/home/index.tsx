import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useSearchParams } from "react-router";

import { CanvasTab } from "@/components/home/canvas-tab";
import { Composer } from "@/components/home/composer";
import { Discovery } from "@/components/home/discovery";
import { DramaTab } from "@/components/home/drama-tab";
import { GreetingTitle } from "@/components/home/greeting-title";
import { MarketingTab } from "@/components/home/marketing-tab";
import { Segmented } from "@/components/home/segmented";
import { DURATION, EASE_OUT } from "@/lib/motion";
import { useComposerStore } from "@/store/composer";
import { takeCarry, takeInspiration } from "@/utils/home/carry";
import { greeting } from "@/utils/home/home";

/** 创作页的四种方式：一句话生成、进画布、做短剧、做营销片 */
type CreateTab = "gen" | "canvas" | "drama" | "marketing";

/**
 * 创作页（设计稿 docs/design/首页生成与对话）：
 * 问候语 + 「生成 / 画布 / 短剧 / 营销」切换；生成是输入卡片（每次发送都新建一段对话并进入），画布是新建与最近画布，
 * 短剧是新建与最近短剧，营销是新建与最近营销片。
 * 内容整体按视口高度留出顶部空白，视觉上居中偏上；用 svh 比例而不是把整组内容垂直居中，
 * 这样「生成 / 画布」两个 tab 内容高度不同，标题也不会跟着跳。
 * 静止时有常驻的氛围动效（设计稿 docs/design/首页 第 11 节）：标题后方的光晕、「创作」的流光、输入卡片边缘的流光。
 * 不放背景视频，视频只留给登录页。
 */
export default function Home() {
  /** 问候语只在进入页面时算一次 */
  const [hello] = useState(() => greeting(new Date().getHours()));
  const [tab, setTab] = useState<CreateTab>("gen");
  const composerArea = useRef<HTMLDivElement>(null);
  function focusComposer() {
    composerArea.current?.querySelector("textarea")?.focus({ preventScroll: true });
    composerArea.current?.scrollIntoView({ block: "center" });
  }
  const fill = useComposerStore((state) => state.fill);
  const [params, setParams] = useSearchParams();
  const reduced = useReducedMotion();
  /** 进入页面时切换控件和内容跟在标题后面依次出现；用户切过 tab 之后换内容不再等 */
  const [switched, setSwitched] = useState(false);
  const rise = reduced ? 0 : 6;

  useEffect(() => {
    const id = params.get("inspiration");
    const carried = takeCarry();
    if (id) {
      const prompt = takeInspiration(id);
      if (prompt) {
        useComposerStore.getState().setMode("image");
        fill(prompt);
      }
      const clean = new URLSearchParams(params);
      clean.delete("inspiration");
      setParams(clean, { replace: true });
      if (prompt) return;
    }
    if (carried) fill(carried);
  }, [fill, params, setParams]);

  return (
    <div
      className={`mx-auto w-full overflow-x-clip px-4 pb-24 md:px-6 ${tab === "gen" ? "max-w-312 pt-4 md:pt-8" : "max-w-260 pt-[clamp(1rem,10svh,6rem)]"}`}
    >
      <div className="relative isolate flex flex-col items-center gap-6 pt-3 text-center">
        <motion.div
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: DURATION.dissolve, ease: EASE_OUT }}
          className="pointer-events-none absolute top-1/2 left-1/2 -z-10 h-105 w-[min(760px,120vw)] -translate-x-1/2 -translate-y-[60%] [--glow:14%] dark:[--glow:18%]"
        >
          <div className="home-aura-blob" />
          <div data-tone="bright" className="home-aura-blob" />
        </motion.div>
        <GreetingTitle hello={hello} />
        <motion.div
          initial={{ opacity: 0, y: rise }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DURATION.base, ease: EASE_OUT, delay: 0.3 }}
          className="flex w-full justify-center"
        >
          <Segmented<CreateTab>
            variant="pill"
            label="创作方式"
            value={tab}
            onChange={(next) => {
              setSwitched(true);
              setTab(next);
            }}
            options={[
              { value: "gen", label: "生成" },
              { value: "canvas", label: "画布" },
              { value: "drama", label: "短剧" },
              { value: "marketing", label: "营销" },
            ]}
          />
        </motion.div>
      </div>

      <motion.div
        key={tab}
        initial={{ opacity: 0, y: rise }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: DURATION.base,
          ease: EASE_OUT,
          delay: switched ? 0 : 0.36,
        }}
      >
        {tab === "gen" ? (
          <>
            <div className="mx-auto mt-5 max-w-210" ref={composerArea}>
              <Composer target="new" />
            </div>
            <Discovery focusComposer={focusComposer} />
          </>
        ) : tab === "canvas" ? (
          <CanvasTab />
        ) : tab === "drama" ? (
          <DramaTab />
        ) : (
          <MarketingTab />
        )}
      </motion.div>
    </div>
  );
}
