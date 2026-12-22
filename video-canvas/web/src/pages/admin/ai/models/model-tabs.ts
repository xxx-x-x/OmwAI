import { Coins, Info, SlidersHorizontal, type LucideIcon } from "lucide-react";
import type { ModelTabId } from "./model-fields";

export const MODEL_TABS: Array<{ id: ModelTabId; label: string; icon: LucideIcon }> = [
  { id: "basic", label: "基本信息", icon: Info },
  { id: "params", label: "能力与参数", icon: SlidersHorizontal },
  { id: "price", label: "积分定价", icon: Coins },
];
