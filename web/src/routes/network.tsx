import { PageHead } from "@/components/layout/page-head";
import { Button, Group, Loader, Stack } from "@mantine/core";

import { IconDownloadFilled, IconListSearch, IconRefresh, IconRss } from "@/components/icons/solid";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { BrowserBackendPanel } from "@/components/network-check/browser-backend-panel";
import { NetworkCheckPanel } from "@/components/network-check/network-check-panel";
import { useNetworkCheck } from "@/hooks/use-network-check";
import { downloadJson, downloadTimestamp } from "@/lib/download";
import classes from "@/routes/network.module.css";

export const Route = createFileRoute("/network")({
  component: NetworkCheckPage,
});

/** 结论列表与右栏并排后需要的宽度; 窄于此值时右栏落到列表下方. */
const PAGE_MAX_WIDTH = 1240;

/**
 * 网络检测.
 * 进入即检测: 没有结论时首屏直接是检测中 (圈 + 骨架行), 不留一个只有按钮、不承载信息的屏.
 * 检测入口在页头: 有结论时再跑一次总是相对上一次结论说的; 请求本身失败时占位里另有一个重试入口.
 */
function NetworkCheckPage() {
  const { t } = useTranslation("networkCheck");
  const { report, checking, retryingSourceId, failed, check, retry } = useNetworkCheck();
  // 全量检测与行内重试共用同一个 mutation: 任一在途时就禁止发起第二个请求, 否则行状态会与实际请求错位.
  const busy = checking || retryingSourceId != null;
  // 只在进入页面时判断一次; ref 挡住 StrictMode 的第二次 effect 与后续重渲染.
  const autoStarted = useRef(false);

  useEffect(() => {
    if (autoStarted.current || report != null || failed || checking) {
      return;
    }
    autoStarted.current = true;
    check();
  }, [check, checking, failed, report]);

  function exportDiagnostics() {
    if (report == null) return;
    downloadJson(`amane-network-${downloadTimestamp()}.json`, {
      checkedAt: new Date(report.checkedAt).toISOString(),
      items: report.items,
    });
  }

  return (
    <Stack gap="lg" maw={PAGE_MAX_WIDTH} mx="auto" w="100%">
      <PageHead
        group="ops"
        title={t("title")}
        description={t("intro")}
        actions={
          <Group gap="xs">
            <Button
              size="sm"
              variant="default"
              leftSection={<IconDownloadFilled size={16} />}
              disabled={report == null}
              onClick={exportDiagnostics}
            >
              {t("exportDiagnostics")}
            </Button>
            <Button
              size="sm"
              leftSection={
                checking ? (
                  <Loader size={14} color="var(--mantine-color-white)" />
                ) : (
                  <IconRefresh size={16} />
                )
              }
              disabled={busy}
              onClick={check}
            >
              {checking ? t("running") : t("rerun")}
            </Button>
          </Group>
        }
      />

      <div className={classes.layout}>
        <div className={classes.main}>
          <NetworkCheckPanel
            report={report}
            checking={checking}
            busy={busy}
            failed={failed}
            retryingSourceId={retryingSourceId}
            onCheck={check}
            onRetry={retry}
          />
        </div>

        <aside className={classes.rail}>
          <BrowserBackendPanel />
          <section className={classes.related}>
            <div className={classes.railHead}>
              <span className={classes.railTitle}>{t("related.title")}</span>
            </div>
            <div className={classes.relatedBody}>
              <Link to="/feeds/sources" className={classes.relatedLink}>
                <IconRss size={15} />
                <span>{t("related.sources")}</span>
              </Link>
              <Link to="/logs" className={classes.relatedLink}>
                <IconListSearch size={15} />
                <span>{t("related.logs")}</span>
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </Stack>
  );
}
