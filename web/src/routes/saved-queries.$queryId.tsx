import { PageHead } from "@/components/layout/page-head";
import {
  Badge,
  Box,
  Button,
  Collapse,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  UnstyledButton,
} from "@mantine/core";
import {
  IconAlertTriangleFilled,
  IconChevronDownFilled,
  IconChevronRightFilled,
  IconDownloadFilled,
  IconExternalLinkFilled,
  IconPencilFilled,
  IconTrashFilled,
} from "@tabler/icons-react";
import { IconDatabaseOff } from "@/components/icons/solid";
import { notifications } from "@mantine/notifications";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import {
  batchSavedQueriesMutation,
  getSavedQueryOptions,
  getSavedQueryResultOptions,
  updateSavedQueryMutation,
} from "@/client/@tanstack/react-query.gen";
import { ListPagination } from "@/components/common/list-pagination";
import { PageSizeSelect } from "@/components/common/page-size-select";
import {
  isSavedQueryFormDirty,
  isSavedQueryFormSubmittable,
  savedQueryFormFromResponse,
  savedQueryFormToUpdateBody,
  SavedQueryFormFields,
  SAVED_QUERY_FORM_MODAL_SIZE,
  type SavedQueryFormState,
} from "@/components/saved-query/saved-query-form";
import { confirm } from "@/lib/confirm";
import { extractErrorMessage } from "@/lib/api-error";
import { formatRelativeTime } from "@/lib/format-relative-time";
import {
  savedQueryBrowseHref,
  SAVED_QUERY_BADGE_COLOR,
  SAVED_QUERY_ENTITY_LABEL_KEY,
} from "@/lib/saved-query/display";
import { downloadSavedQueryResult } from "@/lib/saved-query/download";
import { useUIStore } from "@/stores/ui";
import classes from "./saved-query-detail.module.css";

const savedQuerySearchSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1).default(1),
});

export const Route = createFileRoute("/saved-queries/$queryId")({
  validateSearch: savedQuerySearchSchema,
  search: { middlewares: [stripSearchParams({ page: 1 })] },
  component: SavedQueryDataPage,
});

function formatCell(value: unknown): string {
  if (value === null) return "NULL";
  if (typeof value === "string") return value;
  return String(value);
}

function SavedQueryDataPage() {
  const { queryId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const { t, i18n } = useTranslation(["savedQueries", "common"]);
  const [sqlOpen, setSqlOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<SavedQueryFormState | null>(null);
  const pageSize = useUIStore((s) => s.pageSizes.savedQuery);

  const id = Number(queryId);
  const metaQuery = useQuery(getSavedQueryOptions({ path: { query_id: id } }));
  const resultQuery = useQuery({
    ...getSavedQueryResultOptions({
      path: { query_id: id },
      query: { offset: (search.page - 1) * pageSize, limit: pageSize },
    }),
    enabled: metaQuery.isSuccess,
  });

  function invalidateQueries() {
    void qc.invalidateQueries({ queryKey: [{ _id: "getSavedQuery" }] });
    void qc.invalidateQueries({ queryKey: [{ _id: "getSavedQueryResult" }] });
    void qc.invalidateQueries({ queryKey: [{ _id: "listSavedQueries" }] });
  }

  function showError(err: unknown) {
    notifications.show({
      color: "red",
      message: extractErrorMessage(err, t("common:toast.operationFailed")),
    });
  }

  const updateMutation = useMutation({
    ...updateSavedQueryMutation(),
    onSuccess: () => {
      notifications.show({ color: "blue", message: t("updatedToast") });
      setEditOpen(false);
      invalidateQueries();
    },
    onError: showError,
  });
  const persistMutation = useMutation({
    ...batchSavedQueriesMutation(),
    onSuccess: () => {
      notifications.show({ color: "blue", message: t("persistedToast") });
      invalidateQueries();
    },
    onError: showError,
  });
  const deleteMutation = useMutation({
    ...batchSavedQueriesMutation(),
    onSuccess: async (result) => {
      if (result.affected === 0) {
        notifications.show({
          color: "yellow",
          message: t("deleteNothingToast", { missing: result.missing }),
        });
      } else {
        notifications.show({
          color: "blue",
          message: t("deletedToast", { count: result.affected }),
        });
      }
      await qc.invalidateQueries({ queryKey: [{ _id: "listSavedQueries" }] });
      await navigate({ to: "/saved-queries" });
    },
    onError: showError,
  });

  const query = metaQuery.data;
  const entity = query?.entity;
  const href = query != null ? savedQueryBrowseHref({ id, entity: query.entity }) : null;
  const total = resultQuery.data?.total ?? 0;
  const columns = resultQuery.data?.columns ?? [];
  const rows = resultQuery.data?.rows ?? [];
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const rangeStart = total === 0 ? 0 : (search.page - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, search.page * pageSize);

  async function handleDelete() {
    const ok = await confirm({
      title: t("delete"),
      message: t("confirmDelete", { name: query?.name ?? `#${id}` }),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    deleteMutation.mutate({ body: { action: "delete", ids: [id] } });
  }

  function openEdit() {
    if (query == null) return;
    setEditForm(savedQueryFormFromResponse(query));
    setEditOpen(true);
  }

  if (metaQuery.isLoading) {
    return <Text c="dimmed">{t("common:status.loading")}</Text>;
  }
  if (metaQuery.isError || query == null) {
    return (
      <Stack gap="sm">
        <PageHead group="saved" eyebrowLabel={t("title")} title={`#${id}`} />
        <Text c="dimmed">{t("dataPageNotFound")}</Text>
      </Stack>
    );
  }

  const editDirty =
    editForm != null &&
    isSavedQueryFormDirty(editForm, query) &&
    isSavedQueryFormSubmittable(editForm);

  return (
    <Stack gap="md" style={{ minWidth: 0 }}>
      <PageHead
        group="saved"
        eyebrowLabel={t("title")}
        breadcrumb={
          <>
            <Link to="/saved-queries">{t("title")}</Link>
            <span aria-hidden>/</span>
            <span data-current>{query.name}</span>
          </>
        }
        title={query.name}
        description={query.description.trim() !== "" ? query.description : undefined}
        actions={
          <Group gap="xs" wrap="wrap">
            <Button
              size="xs"
              variant="default"
              leftSection={<IconPencilFilled size={14} />}
              onClick={openEdit}
            >
              {t("common:actions.edit")}
            </Button>
            {href != null && (
              <Button
                component="a"
                href={href}
                target="_blank"
                rel="noreferrer"
                size="xs"
                variant="light"
                leftSection={<IconExternalLinkFilled size={14} />}
              >
                {entity === "actor" ? t("openActors") : t("openMeta")}
              </Button>
            )}
            {!query.persisted && (
              <Button
                size="xs"
                variant="default"
                loading={persistMutation.isPending}
                onClick={() => persistMutation.mutate({ body: { action: "persist", ids: [id] } })}
              >
                {t("persist")}
              </Button>
            )}
            <Button
              size="xs"
              variant="default"
              leftSection={<IconDownloadFilled size={14} />}
              onClick={() => void downloadSavedQueryResult(id, t("common:toast.operationFailed"))}
            >
              {t("download")}
            </Button>
            <Button
              size="xs"
              variant="subtle"
              color="red"
              leftSection={<IconTrashFilled size={14} />}
              loading={deleteMutation.isPending}
              onClick={() => void handleDelete()}
            >
              {t("delete")}
            </Button>
          </Group>
        }
      />

      <div className={classes.metaRow}>
        <Badge size="sm" variant="light" color={SAVED_QUERY_BADGE_COLOR[query.entity]}>
          {t(SAVED_QUERY_ENTITY_LABEL_KEY[query.entity])}
        </Badge>
        {query.persisted && (
          <Badge size="sm" variant="outline" color="teal">
            {t("persistedBadge")}
          </Badge>
        )}
        <span className={classes.metaId}>#{id}</span>
        <span className={classes.metaTime}>
          {t("updatedAt", {
            time: formatRelativeTime(query.updated_at, i18n.language, t("justNow")),
          })}
        </span>
      </div>

      <div className={classes.sqlPanel}>
        <UnstyledButton
          className={classes.sqlToggle}
          onClick={() => setSqlOpen((v) => !v)}
          aria-expanded={sqlOpen}
        >
          <Box c="dimmed" style={{ display: "flex", lineHeight: 0 }}>
            {sqlOpen ? <IconChevronDownFilled size={15} /> : <IconChevronRightFilled size={15} />}
          </Box>
          <span className={classes.sqlLabel}>{t("fieldSql")}</span>
          {!sqlOpen && <span className={classes.sqlPreview}>{query.sql}</span>}
        </UnstyledButton>
        <Collapse expanded={sqlOpen}>
          <pre className={classes.sqlBody}>{query.sql}</pre>
        </Collapse>
      </div>

      <section className={classes.panel}>
        <header className={classes.panelHead}>
          <div className={classes.panelTitle}>
            {t("resultsTitle")}
            <span className={classes.panelCount}>{total}</span>
          </div>
          <div className={classes.panelTools}>
            {total > 0 && (
              <span className={classes.range}>
                {t("common:pagination.range", { start: rangeStart, end: rangeEnd, total })}
              </span>
            )}
            <PageSizeSelect
              sizeKey="savedQuery"
              onChanged={() => void navigate({ search: (prev) => ({ ...prev, page: 1 }) })}
            />
          </div>
        </header>

        {resultQuery.isLoading ? (
          <div className={classes.state}>
            <Loader size="sm" />
          </div>
        ) : resultQuery.isError ? (
          <div className={classes.state}>
            <div className={classes.stateIcon}>
              <IconAlertTriangleFilled size={18} />
            </div>
            <span className={classes.stateText}>{t("dataPageFailed")}</span>
          </div>
        ) : total === 0 ? (
          <div className={classes.state}>
            <div className={classes.stateIcon}>
              <IconDatabaseOff size={18} />
            </div>
            <span className={classes.stateText}>{t("dataPageEmpty")}</span>
          </div>
        ) : (
          <div className={classes.tableWrap}>
            <Table className={classes.table} withRowBorders={false}>
              <Table.Thead>
                <Table.Tr>
                  {columns.map((c) => (
                    <Table.Th key={c}>{c}</Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((row, i) => (
                  <Table.Tr key={i}>
                    {row.map((cell, j) => (
                      <Table.Td key={j}>
                        <Text
                          size="sm"
                          truncate
                          title={formatCell(cell)}
                          className={cell === null ? classes.nullCell : undefined}
                        >
                          {formatCell(cell)}
                        </Text>
                      </Table.Td>
                    ))}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </div>
        )}

        {totalPages > 1 && (
          <footer className={classes.panelFoot}>
            <ListPagination
              totalPages={totalPages}
              page={search.page}
              onChange={(page) => void navigate({ search: (prev) => ({ ...prev, page }) })}
            />
          </footer>
        )}
      </section>

      <Modal
        opened={editOpen}
        onClose={() => setEditOpen(false)}
        title={t("editPreset")}
        size={SAVED_QUERY_FORM_MODAL_SIZE}
        centered
      >
        {editForm != null && (
          <Stack gap="md">
            <SavedQueryFormFields value={editForm} onChange={setEditForm} entityEditable={false} />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setEditOpen(false)}>
                {t("common:actions.cancel")}
              </Button>
              <Button
                loading={updateMutation.isPending}
                disabled={!editDirty}
                onClick={() =>
                  updateMutation.mutate({
                    path: { query_id: id },
                    body: savedQueryFormToUpdateBody(editForm, query),
                  })
                }
              >
                {t("common:actions.save")}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
