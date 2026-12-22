import { useTranslation } from "react-i18next";
import { platformLink } from "@/utils/auth/platform";

/** 钱包与消费历史在网关打开，保留当前创作页面。 */
export function GatewayLinks() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-3 text-sm">
      <a
        className="hover:underline"
        href={platformLink("/wallet")}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("platform.wallet")} ↗
      </a>
      <a
        className="hover:underline"
        href={platformLink("/usage-logs")}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("platform.usage")} ↗
      </a>
    </div>
  );
}
