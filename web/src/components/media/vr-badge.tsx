import { IconView360 } from "@/components/icons/solid";
import { useTranslation } from "react-i18next";
import { OverlayTag } from "@/components/media/overlay-tag";

/** 表格里的 VR 标识; 判定口径见后端 `parsing.is_vr`. */
export function VrBadge() {
  const { t } = useTranslation("metadata");
  return (
    <OverlayTag tone="violet" icon={<IconView360 size={12} />}>
      {t("detail.fields.vr")}
    </OverlayTag>
  );
}

/** 海报上的 VR 水印; 与相位水印同形. */
export function VrOverlayChip() {
  const { t } = useTranslation("metadata");
  return (
    <OverlayTag tone="violet" surface="media" icon={<IconView360 size={12} />}>
      {t("detail.fields.vr")}
    </OverlayTag>
  );
}
