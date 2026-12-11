import { PageHead } from "@/components/layout/page-head";
import { Badge, Button, Group, Modal, Skeleton, Stack } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconFoldersFilled, IconPlusFilled } from "@tabler/icons-react";
import { IconRefresh } from "@/components/icons/solid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  createLibraryMutation,
  listLibrariesOptions,
  listLibrariesQueryKey,
  updateLibraryMutation,
} from "@/client/@tanstack/react-query.gen";
import { batchSubmitTasks } from "@/client/sdk.gen";
import type { LibraryResponse, RefreshSubmission } from "@/client/types.gen";
import { LibraryActionButtons } from "@/components/library/library-actions";
import {
  LIBRARY_FORM_MODAL_SIZE,
  emptyLibraryForm,
  libraryFormFromResponse,
  LibraryFormFields,
  libraryFormToCreateBody,
  libraryFormToUpdateBody,
  type LibraryFormState,
} from "@/components/library/library-form";
import {
  formatMediaCount,
  recognizedPercent,
  useLibraryMediaCounts,
} from "@/components/library/library-stats";
import { LibraryStatStrip, type LibraryStatItem } from "@/components/library/library-stat-strip";
import { extractErrorMessage } from "@/lib/api-error";
import classes from "./libraries.module.css";

export const Route = createFileRoute("/libraries/")({ component: LibrariesPage });

type LibraryTone = "ok" | "pending" | "off";

function libraryTone(library: LibraryResponse, pending: number | undefined): LibraryTone {
  if (library.automation === "none") return "off";
  return (pending ?? 0) > 0 ? "pending" : "ok";
}

const TONE_COLOR = {
  ok: "teal",
  pending: "yellow",
  off: "gray",
} as const satisfies Record<LibraryTone, string>;

const TONE_I18N_KEY = {
  ok: "card.status.ok",
  pending: "card.status.pending",
  off: "card.status.off",
} as const satisfies Record<LibraryTone, string>;

type StatItem = LibraryStatItem;

function LibraryCard({
  library,
  counts,
  language,
  onEdit,
  onCopyConfig,
}: {
  library: LibraryResponse;
  counts: { total: number; scraped: number; pending: number } | undefined;
  language: string;
  onEdit: () => void;
  onCopyConfig: () => void;
}) {
  const { t } = useTranslation(["library", "common"]);
  const tone = libraryTone(library, counts?.pending);
  const percent = recognizedPercent(counts);
  const footNote =
    counts == null
      ? t("card.countUnavailable")
      : percent == null
        ? t("card.empty")
        : t("card.ratio", { percent });

  return (
    <article className={classes.card}>
      <Link
        to="/libraries/$libraryId"
        params={{ libraryId: String(library.id) }}
        className={classes.cardLink}
        aria-label={library.name}
      />
      <div className={classes.cardBody}>
        <div className={classes.cardHead}>
          <span className={classes.cardIcon}>
            <IconFoldersFilled size={17} />
          </span>
          <div className={classes.cardTitle}>
            <span className={classes.cardName}>{library.name}</span>
            <span className={classes.cardPath} title={library.path}>
              {library.path}
            </span>
          </div>
          <Badge size="xs" variant="light" color={TONE_COLOR[tone]} ml="auto" flex="none">
            {t(TONE_I18N_KEY[tone])}
          </Badge>
        </div>

        <div className={classes.cardStats}>
          <div>
            <div className={classes.cardStatValue}>
              {counts == null ? "—" : formatMediaCount(counts.total, language)}
            </div>
            <div className={classes.cardStatLabel}>{t("card.entries")}</div>
          </div>
          <div>
            <div className={classes.cardStatValue}>
              {counts == null ? "—" : formatMediaCount(counts.scraped, language)}
            </div>
            <div className={classes.cardStatLabel}>{t("card.recognized")}</div>
          </div>
          <div>
            <div className={classes.cardStatValue}>
              {counts == null ? "—" : formatMediaCount(counts.pending, language)}
            </div>
            <div className={classes.cardStatLabel}>{t("card.pendingLabel")}</div>
          </div>
        </div>

        <div
          className={classes.bar}
          role="progressbar"
          aria-label={t("card.recognized")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? 0}
        >
          <div className={classes.barFill} style={{ width: `${percent ?? 0}%` }} />
        </div>

        <div className={classes.cardFoot}>
          <span>{footNote}</span>
          <span className={classes.cardActions}>
            <LibraryActionButtons
              library={library}
              onConfigure={onEdit}
              onCopyConfig={onCopyConfig}
            />
          </span>
        </div>
      </div>
    </article>
  );
}

function LibrariesPage() {
  const { t, i18n } = useTranslation(["library", "common"]);
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(listLibrariesOptions());
  const libraries = data?.items ?? [];
  const { counts } = useLibraryMediaCounts(libraries.map((library) => library.id));

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<LibraryFormState>(emptyLibraryForm());
  const [editing, setEditing] = useState<LibraryResponse | null>(null);
  const [editForm, setEditForm] = useState<LibraryFormState>(emptyLibraryForm());

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: listLibrariesQueryKey() });

  const createMutation = useMutation({
    ...createLibraryMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.watchPathAdded"), color: "blue" });
      setCreateOpen(false);
      setCreateForm(emptyLibraryForm());
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const updateMutation = useMutation({
    ...updateLibraryMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.watchPathUpdated"), color: "blue" });
      setEditing(null);
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const scanAllMutation = useMutation({
    mutationFn: async (targets: LibraryResponse[]) => {
      const submissions: RefreshSubmission[] = targets.map((library) => ({
        type: "refresh",
        library_id: library.id,
        scan: ["add"],
      }));
      const { data: result } = await batchSubmitTasks({
        body: { submissions },
        throwOnError: true,
      });
      return result;
    },
    onSuccess: (result) => {
      if (result.submitted > 0) {
        notifications.show({ message: t("common:toast.scanStarted"), color: "blue" });
      }
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  function openCreate(source?: LibraryResponse) {
    setCreateForm(
      source == null
        ? emptyLibraryForm()
        : {
            ...libraryFormFromResponse(source),
            name: source.name ? t("common:copyName", { name: source.name }) : "",
          },
    );
    setCreateOpen(true);
  }

  function submitCreate() {
    createMutation.mutate({
      body: libraryFormToCreateBody(createForm),
    });
  }

  function submitEdit() {
    if (!editing) return;
    updateMutation.mutate({
      path: { library_id: editing.id },
      body: libraryFormToUpdateBody(editForm),
    });
  }

  let fileTotal = 0;
  let scrapedTotal = 0;
  let pendingTotal = 0;
  let countsComplete = libraries.length > 0;
  for (const library of libraries) {
    const entry = counts.get(library.id);
    if (entry == null) {
      countsComplete = false;
      continue;
    }
    fileTotal += entry.total;
    scrapedTotal += entry.scraped;
    pendingTotal += entry.pending;
  }
  const overallPercent = fileTotal === 0 ? null : Math.round((scrapedTotal / fileTotal) * 100);
  const numberOrDash = (value: number) =>
    countsComplete ? formatMediaCount(value, i18n.language) : "—";

  const stats: StatItem[] = [
    {
      label: t("stats.libraries"),
      value: formatMediaCount(libraries.length, i18n.language),
      note: t("stats.librariesNote"),
    },
    {
      label: t("stats.files"),
      value: numberOrDash(fileTotal),
      note: t("stats.filesNote"),
    },
    {
      label: t("stats.scraped"),
      value: countsComplete ? numberOrDash(scrapedTotal) : "—",
      note:
        overallPercent == null
          ? t("stats.scrapedNote")
          : t("stats.scrapedRatio", { percent: overallPercent }),
      tone: "ok",
    },
    {
      label: t("stats.pending"),
      value: countsComplete ? numberOrDash(pendingTotal) : "—",
      note: t("stats.pendingNote"),
      tone: pendingTotal > 0 ? "warn" : undefined,
    },
  ];

  return (
    <Stack gap="lg">
      <PageHead
        group="library"
        title={t("title")}
        count={t("headCount", { count: libraries.length })}
        description={t("indexDescription")}
        actions={
          <Group gap="sm">
            {libraries.length > 0 ? (
              <Button
                variant="default"
                leftSection={<IconRefresh size={16} />}
                loading={scanAllMutation.isPending}
                onClick={() => scanAllMutation.mutate(libraries)}
              >
                {t("scanAll")}
              </Button>
            ) : null}
            <Button
              variant={libraries.length === 0 ? "default" : "filled"}
              leftSection={<IconPlusFilled size={16} />}
              onClick={() => openCreate()}
            >
              {t("common:actions.add")}
            </Button>
          </Group>
        }
      />

      {isLoading ? <Skeleton height={220} radius="lg" /> : null}

      {!isLoading && libraries.length === 0 ? (
        <div className={classes.empty}>
          <IconFoldersFilled size={30} stroke={1} className={classes.emptyIcon} />
          <p className={classes.emptyText}>{t("emptyList")}</p>
          {/* 页头已有主行动, 空态里的同一个动作退为次级, 每屏只留一个 Primary. */}
          <Button
            variant="default"
            leftSection={<IconPlusFilled size={16} />}
            onClick={() => openCreate()}
          >
            {t("common:actions.add")}
          </Button>
        </div>
      ) : null}

      {libraries.length > 0 ? (
        <>
          <LibraryStatStrip items={stats} />

          <div className={classes.cardGrid}>
            {libraries.map((library) => (
              <LibraryCard
                key={library.id}
                library={library}
                counts={counts.get(library.id)}
                language={i18n.language}
                onEdit={() => {
                  setEditing(library);
                  setEditForm(libraryFormFromResponse(library));
                }}
                onCopyConfig={() => openCreate(library)}
              />
            ))}
          </div>
        </>
      ) : null}

      <Modal
        opened={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("common:actions.add")}
        size={LIBRARY_FORM_MODAL_SIZE}
        centered
      >
        <Stack gap="md">
          <LibraryFormFields value={createForm} onChange={setCreateForm} showCreateOnly />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setCreateOpen(false)}>
              {t("common:actions.cancel")}
            </Button>
            <Button
              loading={createMutation.isPending}
              disabled={!createForm.path.trim() || !createForm.video_template.trim()}
              onClick={submitCreate}
            >
              {createMutation.isPending ? t("common:actions.saving") : t("common:actions.save")}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={editing != null}
        onClose={() => setEditing(null)}
        title={t("configureLibrary")}
        size={LIBRARY_FORM_MODAL_SIZE}
        centered
      >
        <Stack gap="md">
          <LibraryFormFields value={editForm} onChange={setEditForm} showCreateOnly={false} />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEditing(null)}>
              {t("common:actions.cancel")}
            </Button>
            <Button
              loading={updateMutation.isPending}
              disabled={!editForm.video_template.trim()}
              onClick={submitEdit}
            >
              {updateMutation.isPending ? t("common:actions.saving") : t("common:actions.save")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
