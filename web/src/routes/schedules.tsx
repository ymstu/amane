import { PageHead } from "@/components/layout/page-head";
import { Button, Divider, Group, Modal, Stack, Switch, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconClockFilled,
  IconCopyFilled,
  IconPencilFilled,
  IconPlusFilled,
  IconTrashFilled,
} from "@tabler/icons-react";
import { IconClockPlay } from "@/components/icons/solid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  createScheduleMutation,
  deleteScheduleMutation,
  getScheduleSchemaOptions,
  listSchedulesOptions,
  listSchedulesQueryKey,
  triggerScheduleMutation,
  updateScheduleMutation,
} from "@/client/@tanstack/react-query.gen";
import type { ScheduleCreateRequest, ScheduleResponse } from "@/client/types.gen";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import { CronPicker } from "@/components/cron-picker";
import { SchedulePayloadFacts, SchedulePayloadSummary } from "@/components/schedule/payload-view";
import { DiscriminatedSchemaForm } from "@/components/schema-form/discriminated-schema-form";
import { extractErrorMessage } from "@/lib/api-error";
import { confirm } from "@/lib/confirm";
import { DEFAULT_CRON, isUsableCron } from "@/lib/cron";
import { ROUTINE_TYPES } from "@/lib/exhaustive-maps";
import classes from "./schedules.module.css";

export const Route = createFileRoute("/schedules")({ component: SchedulesPage });

function formatDateTime(value: string | null | undefined, never: string): string {
  if (value == null) {
    return never;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

function SchedulesPage() {
  const { t } = useTranslation(["schedules", "tasks", "common"]);
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(listSchedulesOptions());

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [cron, setCron] = useState(DEFAULT_CRON);
  const [initialSubmission, setInitialSubmission] = useState<ScheduleResponse["payload"]>();
  const [enabled, setEnabled] = useState(true);

  const [editing, setEditing] = useState<ScheduleResponse | null>(null);
  const [editName, setEditName] = useState("");
  const [editCron, setEditCron] = useState("");
  const [editEnabled, setEditEnabled] = useState(true);

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: listSchedulesQueryKey() });

  const createMutation = useMutation({
    ...createScheduleMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.scheduleCreated"), color: "blue" });
      setCreateOpen(false);
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const updateMutation = useMutation({
    ...updateScheduleMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.scheduleUpdated"), color: "blue" });
      setEditing(null);
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const toggleMutation = useMutation({ ...updateScheduleMutation(), onSuccess: invalidate });
  const deleteMutation = useMutation({
    ...deleteScheduleMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.scheduleDeleted"), color: "blue" });
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const triggerMutation = useMutation({
    ...triggerScheduleMutation(),
    onSuccess: () =>
      notifications.show({ message: t("common:toast.scheduleTriggered"), color: "blue" }),
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  function openCreate(source?: ScheduleResponse) {
    setName(source?.name ? t("common:copyName", { name: source.name }) : "");
    setCron(source?.cron ?? DEFAULT_CRON);
    setInitialSubmission(source?.payload);
    setEnabled(source?.enabled ?? true);
    setCreateOpen(true);
  }

  function submitEdit() {
    if (!editing) return;
    updateMutation.mutate({
      path: { schedule_id: editing.id },
      body: { name: editName.trim() || null, cron: editCron.trim(), enabled: editEnabled },
    });
  }

  async function handleDelete(scheduleId: number) {
    const ok = await confirm({
      title: t("confirm.deleteTitle"),
      message: t("confirm.deleteMessage"),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    deleteMutation.mutate({ path: { schedule_id: scheduleId } });
  }

  const items = data?.items ?? [];
  const enabledCount = items.filter((schedule) => schedule.enabled).length;

  return (
    <Stack gap="md">
      <PageHead
        group="ops"
        title={t("title")}
        count={t("pageCount", { total: items.length, enabled: enabledCount })}
        description={t("pageDescription")}
        actions={
          <Button leftSection={<IconPlusFilled size={16} />} onClick={() => openCreate()}>
            {t("newSchedule")}
          </Button>
        }
      />

      {!isLoading && items.length === 0 ? (
        <div className={classes.empty}>
          <span className={classes.emptyIcon}>
            <IconClockFilled size={18} />
          </span>
          <span className={classes.emptyTitle}>{t("empty")}</span>
          <span className={classes.emptyHint}>{t("emptyHint")}</span>
          {/* 页头已有主行动, 空态里的同一个动作退为次级, 每屏只留一个 Primary. */}
          <Button
            size="sm"
            variant="default"
            leftSection={<IconPlusFilled size={14} />}
            onClick={() => openCreate()}
          >
            {t("newSchedule")}
          </Button>
        </div>
      ) : (
        <div className={classes.grid}>
          {items.map((schedule) => (
            <div key={schedule.id} className={classes.tile}>
              <div className={classes.head}>
                <span className={classes.iconBox}>
                  <IconClockFilled size={16} />
                </span>
                <div className={classes.titleWrap}>
                  <div className={classes.name}>
                    {schedule.name || t(`tasks:filters.${schedule.task_type}`)}
                  </div>
                  <div className={classes.type}>{t(`tasks:filters.${schedule.task_type}`)}</div>
                </div>
                <span className={classes.status} data-on={schedule.enabled ? "true" : "false"}>
                  {schedule.enabled ? t("labels.enabled") : t("labels.disabled")}
                </span>
              </div>

              <div className={classes.cron}>{schedule.cron}</div>

              <div className={classes.facts}>
                <div>
                  <div className={classes.factLabel}>{t("labels.nextRun")}</div>
                  <div className={classes.factValue}>
                    {formatDateTime(schedule.next_run, t("labels.never"))}
                  </div>
                </div>
                <div>
                  <div className={classes.factLabel}>{t("labels.lastRun")}</div>
                  <div className={classes.factValue}>
                    {formatDateTime(schedule.last_run, t("labels.never"))}
                  </div>
                </div>
              </div>

              <div className={classes.payload}>
                <SchedulePayloadSummary payload={schedule.payload} />
              </div>

              <div className={classes.foot}>
                <div className={classes.actions}>
                  <Switch
                    size="xs"
                    checked={schedule.enabled}
                    onChange={() =>
                      toggleMutation.mutate({
                        path: { schedule_id: schedule.id },
                        body: { enabled: !schedule.enabled },
                      })
                    }
                    aria-label={schedule.name || t(`tasks:filters.${schedule.task_type}`)}
                  />
                  <HintedActionIcon
                    variant="subtle"
                    size="sm"
                    label={t("actions.trigger")}
                    loading={triggerMutation.isPending}
                    onClick={() => triggerMutation.mutate({ path: { schedule_id: schedule.id } })}
                  >
                    <IconClockPlay size={15} />
                  </HintedActionIcon>
                  <HintedActionIcon
                    variant="subtle"
                    size="sm"
                    label={t("common:actions.edit")}
                    onClick={() => {
                      setEditing(schedule);
                      setEditName(schedule.name ?? "");
                      setEditCron(schedule.cron);
                      setEditEnabled(schedule.enabled);
                    }}
                  >
                    <IconPencilFilled size={15} />
                  </HintedActionIcon>
                  <HintedActionIcon
                    variant="subtle"
                    size="sm"
                    label={t("common:actions.copyConfig")}
                    onClick={() => openCreate(schedule)}
                  >
                    <IconCopyFilled size={15} />
                  </HintedActionIcon>
                  <HintedActionIcon
                    variant="subtle"
                    size="sm"
                    color="red"
                    label={t("common:actions.delete")}
                    loading={deleteMutation.isPending}
                    onClick={() => void handleDelete(schedule.id)}
                  >
                    <IconTrashFilled size={15} />
                  </HintedActionIcon>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        opened={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("newSchedule")}
        size="lg"
        centered
      >
        {createOpen && (
          <DiscriminatedSchemaForm
            types={ROUTINE_TYPES}
            defaultType={initialSubmission?.type ?? "cleanup"}
            initialSubmission={initialSubmission}
            active={createOpen}
            schemaQuery={getScheduleSchemaOptions()}
            saving={createMutation.isPending}
            submitDisabled={!isUsableCron(cron)}
            submitLabel={t("common:actions.save")}
            header={
              <Stack gap="md">
                <TextInput
                  label={t("fields.name")}
                  placeholder={t("fields.namePlaceholder")}
                  value={name}
                  onChange={(e) => setName(e.currentTarget.value)}
                />
                <CronPicker value={cron} onChange={setCron} />
                {initialSubmission != null && (
                  <Switch
                    label={t("fields.enabled")}
                    checked={enabled}
                    onChange={(event) => setEnabled(event.currentTarget.checked)}
                  />
                )}
              </Stack>
            }
            onSubmit={(submission) => {
              createMutation.mutate({
                body: {
                  name: name.trim() || null,
                  cron: cron.trim(),
                  enabled,
                  // Schema 表单产出松散 Record; 此处桥接到 OpenAPI submission 联合.
                  submission: submission as ScheduleCreateRequest["submission"],
                },
              });
            }}
          />
        )}
      </Modal>

      <Modal
        opened={editing != null}
        onClose={() => setEditing(null)}
        title={t("editSchedule")}
        size="lg"
        centered
      >
        <Stack gap="md">
          <TextInput
            label={t("fields.name")}
            value={editName}
            onChange={(e) => setEditName(e.currentTarget.value)}
          />
          {editing != null && (
            <CronPicker key={editing.id} value={editCron} onChange={setEditCron} />
          )}
          <Switch
            label={t("fields.enabled")}
            checked={editEnabled}
            onChange={(e) => setEditEnabled(e.currentTarget.checked)}
          />
          {editing != null && (
            <>
              <Divider />
              <SchedulePayloadFacts payload={editing.payload} />
            </>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEditing(null)}>
              {t("common:actions.cancel")}
            </Button>
            <Button
              loading={updateMutation.isPending}
              disabled={!isUsableCron(editCron)}
              onClick={submitEdit}
            >
              {t("common:actions.save")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
