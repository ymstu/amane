import { notifications } from "@mantine/notifications";
import { IconHeartFilled } from "@/components/icons/solid";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { memo, type MouseEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { batchActorsMutation, listActorsQueryKey } from "@/client/@tanstack/react-query.gen";
import type { ActorResponse } from "@/client/types.gen";
import { ProxyImage } from "@/components/media/proxy-image";
import { useFavoritePending } from "@/hooks/use-favorite-pending";
import { extractErrorMessage } from "@/lib/api-error";
import { ageFromBirthday } from "@/lib/format-birthday";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { proxyImageUrl } from "@/lib/utils";
import classes from "./actor-card.module.css";

interface ActorCardProps {
  item: ActorResponse;
}

/** 列表接口的别名/标签为空; 有则用它当第二行, 没有时退回生日, 不凭名字造罗马字. */
function secondaryLine(item: ActorResponse, birthdayLabel: string | null): string | null {
  const alias = item.aliases?.find((value) => value.trim().length > 0);
  return alias ?? birthdayLabel;
}

export const ActorCard = memo(function ActorCard({ item }: ActorCardProps) {
  const { t, i18n } = useTranslation(["metadata", "common"]);
  const queryClient = useQueryClient();
  const [errored, setErrored] = useState(false);
  const imageUrl = proxyImageUrl(item.image_urls?.[0]);
  const showImage = Boolean(imageUrl) && !errored;
  const age = ageFromBirthday(item.birthday);
  const birthdayLabel = item.birthday
    ? age != null
      ? t("actors.birthdayWithAge", { date: item.birthday, age })
      : item.birthday
    : null;
  const secondary = secondaryLine(item, birthdayLabel);
  const genderLabel =
    item.gender === "female"
      ? t("browse.person.genderFemale")
      : item.gender === "male"
        ? t("browse.person.genderMale")
        : null;
  const tags =
    item.user_tags != null && item.user_tags.length > 0
      ? item.user_tags.slice(0, 2).map((tag) => tag.name)
      : [
          genderLabel,
          item.cup ? t("actors.cupShort", { cup: item.cup }) : null,
          item.height != null ? t("browse.person.cm", { value: item.height }) : null,
        ].filter((value): value is string => value != null);
  const updatedLabel =
    item.updated_at != null
      ? t("actors.updatedRelative", {
          time: formatRelativeTime(item.updated_at, i18n.language, t("actors.justNow")),
        })
      : null;

  const favorite = useMutation({
    ...batchActorsMutation(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: listActorsQueryKey() }),
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const { pendingIds, run } = useFavoritePending();
  const favoritePending = pendingIds.has(item.id);

  function toggleFavorite(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    void run(item.id, async () => {
      await favorite.mutateAsync({
        body: { ids: [item.id], action: item.is_favorite ? "unfavorite" : "favorite" },
      });
    });
  }

  return (
    <div className={classes.card}>
      <Link
        to="/actors/$actorId"
        params={{ actorId: String(item.id) }}
        className={classes.link}
        aria-label={item.name}
      >
        <div className={classes.media}>
          {showImage ? (
            <ProxyImage
              src={imageUrl}
              alt={item.name}
              referrerPolicy="no-referrer"
              className={classes.image}
              onError={() => setErrored(true)}
            />
          ) : (
            <div className={classes.empty}>
              <span className={classes.emptyInitial}>{item.name.slice(0, 1)}</span>
            </div>
          )}
          <div className={classes.scrim} aria-hidden />
          <div className={classes.copy}>
            <div className={classes.name} title={item.name}>
              {item.name}
            </div>
            {secondary != null && <div className={classes.secondary}>{secondary}</div>}
            {tags.length > 0 && (
              <div className={classes.tags}>
                {tags.map((tag) => (
                  <span key={tag} className={classes.tag}>
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {updatedLabel != null && (
              <div className={classes.foot}>
                <span className={classes.dot} aria-hidden />
                {updatedLabel}
              </div>
            )}
          </div>
        </div>
      </Link>
      {item.count != null && (
        <div className={classes.top}>
          <span className={classes.works}>
            {t("actors.worksCountShort", { count: item.count })}
          </span>
        </div>
      )}
      <button
        type="button"
        className={`${classes.fav}${favoritePending ? ` ${classes.favBusy}` : ""}`}
        aria-pressed={item.is_favorite === true}
        aria-label={item.is_favorite ? t("favorite.remove") : t("favorite.add")}
        disabled={favoritePending}
        onClick={toggleFavorite}
      >
        {item.is_favorite ? <IconHeartFilled size={13} /> : <IconHeartFilled size={13} />}
      </button>
    </div>
  );
});
