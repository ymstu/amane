import { PageHead } from "@/components/layout/page-head";
import { Button, Checkbox, Group, Modal, Skeleton, Stack, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconTrashFilled } from "@tabler/icons-react";
import {
  IconBookmarkFilled,
  IconDownloadFilled,
  IconPlusFilled,
  IconSearchFilled,
} from "@/components/icons/solid";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  batchSavedQueriesMutation,
  createSavedQueryMutation,
  getSavedQueryResultOptions,
  listSavedQueriesOptions,
  updateSavedQueryMutation,
} from "@/client/@tanstack/react-query.gen";
import type { SavedQueryEntity, SavedQueryResponse } from "@/client/types.gen";
import { FilterChip } from "@/components/common/filter-chip";
import { SavedQueryCard } from "@/components/saved-query/saved-query-card";
import {
  emptySavedQueryForm,
  isSavedQueryFormDirty,
  isSavedQueryFormSubmittable,
  savedQueryFormFromResponse,
  savedQueryFormToCreateBody,
  savedQueryFormToUpdateBody,
  SavedQueryFormFields,
  SAVED_QUERY_FORM_MODAL_SIZE,
  type SavedQueryFormState,
} from "@/components/saved-query/saved-query-form";
import { useIdSelection } from "@/hooks/use-id-selection";
import { extractErrorMessage } from "@/lib/api-error";
import { confirm } from "@/lib/confirm";
import { downloadJson, downloadTimestamp } from "@/lib/download";
import { SAVED_QUERY_ENTITIES } from "@/lib/exhaustive-maps";
import { SAVED_QUERY_ENTITY_LABEL_KEY } from "@/lib/saved-query/display";
import { downloadSavedQueryResult } from "@/lib/saved-query/download";
import classes from "./saved-queries.module.css";

type EntityFilter = SavedQueryEntity | "all";

const ENTITY_FILTERS: readonly EntityFilter[] = ["all", ...SAVED_QUERY_ENTITIES];

export const Route = createFileRoute("/saved-queries/")({ component: SavedQueriesPage });

function SavedQueriesPage() {
  const { t } = useTranslation(["savedQueries", "common"]);
  const queryClient = useQueryClient();
  const navigate = Route.useNavigate();
  const [search, setSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState<EntityFilter>("all");
  // 本页是纯前端过滤: 可见集合由搜索词与实体筛选决定, 变化时清空多选.
  const selection = useIdSelection(JSON.stringify({ search, entityFilter }));
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<SavedQueryFormState>(emptySavedQueryForm);
  const [editing, setEditing] = useState<SavedQueryResponse | null>(null);
  const [editForm, setEditForm] = useState<SavedQueryFormState>(emptySavedQueryForm);

  // 本页只管理已保留的预设; 会话内的临时预设留在会话页查看.
  const listQuery = useQuery(listSavedQueriesOptions({ query: { persisted_only: true } }));
  const items = useMemo(() => listQuery.data?.items ?? [], [listQuery.data]);

  const needle = search.trim().toLowerCase();
  const visible = useMemo(
    () =>
      items.filter((query) => {
        if (entityFilter !== "all" && query.entity !== entityFilter) return false;
        if (needle === "") return true;
        return (
          query.name.toLowerCase().includes(needle) ||
          query.description.toLowerCase().includes(needle)
        );
      }),
    [entityFilter, items, needle],
  );
  const visibleIds = visible.map((query) => query.id);
  const allVisibleSelected = selection.isAllSelected(visibleIds);

  // 结果数是真实查询的 total; 每个可见预设各取一页 (limit 1) 用于列表展示.
  const countQueries = useQueries({
    queries: visible.map((query) => ({
      ...getSavedQueryResultOptions({ path: { query_id: query.id }, query: { limit: 1 } }),
      staleTime: 60_000,
      retry: false,
    })),
  });
  const hitCounts = new Map(
    visible.map((query, index) => [query.id, countQueries[index]?.data?.total] as const),
  );

  function entityCount(entity: EntityFilter): number {
    if (entity === "all") {
      return items.length;
    }
    return items.filter((query) => query.entity === entity).length;
  }

  function invalidateLists() {
    void queryClient.invalidateQueries({ queryKey: [{ _id: "listSavedQueries" }] });
  }

  function showError(err: unknown) {
    notifications.show({
      color: "red",
      message: extractErrorMessage(err, t("common:toast.operationFailed")),
    });
  }

  const createMutation = useMutation({
    ...createSavedQueryMutation(),
    onSuccess: (created) => {
      notifications.show({ color: "blue", message: t("createdToast") });
      setCreateOpen(false);
      setCreateForm(emptySavedQueryForm());
      invalidateLists();
      void navigate({
        to: "/saved-queries/$queryId",
        params: { queryId: String(created.id) },
      });
    },
    onError: showError,
  });
  const updateMutation = useMutation({
    ...updateSavedQueryMutation(),
    onSuccess: () => {
      notifications.show({ color: "blue", message: t("updatedToast") });
      setEditing(null);
      invalidateLists();
      void queryClient.invalidateQueries({ queryKey: [{ _id: "getSavedQuery" }] });
      void queryClient.invalidateQueries({ queryKey: [{ _id: "getSavedQueryResult" }] });
    },
    onError: showError,
  });
  const deleteMutation = useMutation({
    ...batchSavedQueriesMutation(),
    onSuccess: (result) => {
      if (result.affected === 0) {
        notifications.show({
          color: "yellow",
          message: t("deleteNothingToast", { missing: result.missing }),
        });
      } else if (result.missing > 0) {
        notifications.show({
          color: "blue",
          message: t("deletedPartialToast", { deleted: result.affected, missing: result.missing }),
        });
      } else {
        notifications.show({
          color: "blue",
          message: t("deletedToast", { count: result.affected }),
        });
      }
      selection.clear();
      invalidateLists();
    },
    onError: showError,
  });

  function submitCreate() {
    createMutation.mutate({ body: savedQueryFormToCreateBody(createForm) });
  }

  function submitEdit() {
    if (editing == null) return;
    updateMutation.mutate({
      path: { query_id: editing.id },
      body: savedQueryFormToUpdateBody(editForm, editing),
    });
  }

  async function handleDelete(query: SavedQueryResponse) {
    const ok = await confirm({
      title: t("delete"),
      message: t("confirmDelete", { name: query.name }),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    deleteMutation.mutate({ body: { action: "delete", ids: [query.id] } });
  }

  async function handleBatchDelete() {
    const ids = selection.selectedIds;
    const ok = await confirm({
      title: t("delete"),
      message: t("confirmBatchDelete", { count: ids.length }),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    deleteMutation.mutate({ body: { action: "delete", ids } });
  }

  const editDirty = editing != null && isSavedQueryFormDirty(editForm, editing);
  const createDisabled = !isSavedQueryFormSubmittable(createForm);
  const editDisabled = !editDirty || !isSavedQueryFormSubmittable(editForm);

  return (
    <Stack gap="md" className={classes.page} w="100%">
      <PageHead
        group="saved"
        title={t("title")}
        count={t("pageCount", { count: items.length })}
        description={t("pageDescription")}
        actions={
          <Group gap="xs">
            <Button
              variant="default"
              leftSection={<IconDownloadFilled size={16} />}
              disabled={items.length === 0}
              onClick={() => downloadJson(`amane-saved-queries-${downloadTimestamp()}.json`, items)}
            >
              {t("exportAll")}
            </Button>
            <Button leftSection={<IconPlusFilled size={16} />} onClick={() => setCreateOpen(true)}>
              {t("newPreset")}
            </Button>
          </Group>
        }
      />

      <div className={classes.toolbar}>
        <TextInput
          className={classes.search}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          placeholder={t("searchPlaceholder")}
          leftSection={<IconSearchFilled size={16} />}
        />
        {ENTITY_FILTERS.map((entity) => (
          <FilterChip
            key={entity}
            label={entity === "all" ? t("filterAll") : t(SAVED_QUERY_ENTITY_LABEL_KEY[entity])}
            count={entityCount(entity)}
            active={entityFilter === entity}
            onClick={() => setEntityFilter(entity)}
          />
        ))}
        <span className={classes.grow} />
        <Checkbox
          size="sm"
          checked={allVisibleSelected}
          indeterminate={!allVisibleSelected && selection.selectedIds.length > 0}
          disabled={visibleIds.length === 0}
          onChange={() => selection.toggleAll(visibleIds)}
          label={t("selectAll")}
        />
        {selection.selectedIds.length > 0 && (
          <>
            <Button
              size="compact-sm"
              color="red"
              variant="light"
              leftSection={<IconTrashFilled size={14} />}
              loading={deleteMutation.isPending}
              onClick={() => void handleBatchDelete()}
            >
              {t("batchDelete")}
            </Button>
            <span className={classes.selectedCount}>
              {t("common:batch.selected", { count: selection.selectedIds.length })}
            </span>
          </>
        )}
      </div>

      <div className={classes.panel}>
        <div className={classes.head}>
          <span />
          <span>{t("columns.preset")}</span>
          <span className={classes.conditions}>{t("columns.conditions")}</span>
          <span className={classes.count}>{t("columns.results")}</span>
          <span className={classes.updated}>{t("columns.updated")}</span>
          <span className={classes.end}>{t("columns.actions")}</span>
        </div>

        {listQuery.isPending && (
          <Stack gap={0}>
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className={classes.skeletonRow}>
                <Skeleton h={18} />
              </div>
            ))}
          </Stack>
        )}

        {listQuery.isError && (
          <div className={classes.empty}>
            <Text c="red" size="sm">
              {t("loadFailed")}
            </Text>
          </div>
        )}

        {!listQuery.isPending && !listQuery.isError && items.length === 0 && (
          <div className={classes.empty}>
            <span className={classes.emptyIcon}>
              <IconBookmarkFilled size={18} />
            </span>
            <span className={classes.emptyTitle}>{t("empty")}</span>
            <span className={classes.emptyHint}>{t("emptyHint")}</span>
            {/* 页头已有主行动, 空态里的同一个动作退为次级, 每屏只留一个 Primary. */}
            <Button
              size="sm"
              variant="default"
              leftSection={<IconPlusFilled size={14} />}
              onClick={() => setCreateOpen(true)}
            >
              {t("newPreset")}
            </Button>
          </div>
        )}

        {!listQuery.isPending && !listQuery.isError && items.length > 0 && visible.length === 0 && (
          <div className={classes.empty}>
            <span className={classes.emptyIcon}>
              <IconSearchFilled size={18} />
            </span>
            <span className={classes.emptyTitle}>{t("emptyFiltered")}</span>
            <span className={classes.emptyHint}>{t("emptyFilteredHint")}</span>
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                setSearch("");
                setEntityFilter("all");
              }}
            >
              {t("clearFilters")}
            </Button>
          </div>
        )}

        {visible.map((query) => (
          <SavedQueryCard
            key={query.id}
            query={query}
            hitCount={hitCounts.get(query.id)}
            selected={selection.selected.has(query.id)}
            onToggleSelect={() => selection.toggleOne(query.id)}
            onDownload={() =>
              void downloadSavedQueryResult(query.id, t("common:toast.operationFailed"))
            }
            onEdit={() => {
              setEditing(query);
              setEditForm(savedQueryFormFromResponse(query));
            }}
            onDelete={() => void handleDelete(query)}
          />
        ))}
      </div>

      <Modal
        opened={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("newPreset")}
        size={SAVED_QUERY_FORM_MODAL_SIZE}
        centered
      >
        <Stack gap="md">
          <SavedQueryFormFields value={createForm} onChange={setCreateForm} entityEditable />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setCreateOpen(false)}>
              {t("common:actions.cancel")}
            </Button>
            <Button
              loading={createMutation.isPending}
              disabled={createDisabled}
              onClick={submitCreate}
            >
              {t("common:actions.save")}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={editing != null}
        onClose={() => setEditing(null)}
        title={t("editPreset")}
        size={SAVED_QUERY_FORM_MODAL_SIZE}
        centered
      >
        <Stack gap="md">
          <SavedQueryFormFields value={editForm} onChange={setEditForm} entityEditable={false} />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEditing(null)}>
              {t("common:actions.cancel")}
            </Button>
            <Button loading={updateMutation.isPending} disabled={editDisabled} onClick={submitEdit}>
              {t("common:actions.save")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
