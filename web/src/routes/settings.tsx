import {
  Alert,
  Box,
  Center,
  Group,
  Loader,
  NavLink,
  Paper,
  Select,
  Stack,
  Text,
} from "@mantine/core";
import { IconAlertCircleFilled } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { isHidden, resolveSchema } from "@/components/schema-form/schema";
import { PageHead } from "@/components/layout/page-head";
import { SchemaForm } from "@/components/schema-form/schema-form";
import { useConfig, useConfigSchema, useUpdateConfig } from "@/hooks/use-config";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import { extractErrorMessage } from "@/lib/api-error";
import classes from "./settings.module.css";

const settingsSearchSchema = z.object({
  section: z.string().optional(),
});

export const Route = createFileRoute("/settings")({
  validateSearch: settingsSearchSchema,
  component: SettingsPage,
});

function SettingsPage() {
  const { t } = useTranslation("settings");
  const { section } = Route.useSearch();
  const navigate = Route.useNavigate();
  const narrow = useNarrowViewport("md");
  const { data: schema, isLoading: schemaLoading, error: schemaError } = useConfigSchema();
  const { data: values, isLoading: valuesLoading, error: valuesError } = useConfig();
  const saveMutation = useUpdateConfig();

  const resolvedSchema = useMemo(() => (schema ? resolveSchema(schema, schema) : null), [schema]);

  const sectionKeys = useMemo(() => {
    if (!resolvedSchema?.properties) return [];
    return Object.entries(resolvedSchema.properties)
      .filter(([, value]) => typeof value !== "boolean" && !isHidden(value))
      .map(([key]) => key);
  }, [resolvedSchema]);

  const currentSection =
    (section && sectionKeys.includes(section) ? section : sectionKeys[0]) ?? null;

  const loading = schemaLoading || valuesLoading;
  const error = schemaError ?? valuesError;

  return (
    <Stack gap="md" pb={160}>
      <PageHead group="settings" title={t("title")} description={t("intro")} />

      {loading && (
        <Center py="xl">
          <Loader size="sm" />
        </Center>
      )}

      {error && (
        <Alert icon={<IconAlertCircleFilled size={18} />} color="red" variant="light">
          {extractErrorMessage(error, t("config.loadError"))}
        </Alert>
      )}

      {!loading && !error && resolvedSchema && values && currentSection && (
        <Group align="flex-start" gap="lg" wrap={narrow ? "wrap" : "nowrap"}>
          {narrow ? (
            // 窄屏侧栏与表单无法并排: 220px 固定导航会把字段压到几十像素宽.
            <Select
              w="100%"
              allowDeselect={false}
              value={currentSection}
              onChange={(key) => {
                if (key) void navigate({ search: { section: key } });
              }}
              data={sectionKeys.map((key) => ({
                value: key,
                // Schema 顶层分组名运行时才知, 动态表单例外.
                label: t(`tabs.${key}` as never, { defaultValue: key }),
              }))}
            />
          ) : (
            <nav className={classes.toc}>
              {sectionKeys.map((key) => (
                <NavLink
                  key={key}
                  className={classes.tocItem}
                  // Schema 顶层分组名运行时才知, 动态表单例外.
                  label={t(`tabs.${key}` as never, { defaultValue: key })}
                  active={currentSection === key}
                  onClick={() => void navigate({ search: { section: key } })}
                  variant="subtle"
                />
              ))}
            </nav>
          )}

          <Box className={classes.body}>
            {sectionKeys.map((key) => {
              if (key !== currentSection) return null;
              const sectionSchema = resolvedSchema.properties?.[key];
              if (!sectionSchema || typeof sectionSchema === "boolean") return null;
              // Schema 顶层 key 运行时才知; 桥接到按 section 切分的表单 values.
              const sectionValues = (values as Record<string, Record<string, unknown>>)[key] ?? {};
              return (
                <Paper key={key} className="am-panel" withBorder p={0}>
                  <div className="am-panel-head">
                    <Text fw={600} size="sm">
                      {/* Schema 顶层分组名运行时才知, 动态表单例外. */}
                      {t(`tabs.${key}` as never, { defaultValue: key })}
                    </Text>
                  </div>
                  <Box p="md">
                    {t(`sections.${key}` as never, { defaultValue: "" }) ? (
                      <Text size="sm" c="dimmed" mb="md">
                        {t(`sections.${key}` as never)}
                      </Text>
                    ) : null}
                    <SchemaForm
                      schema={sectionSchema}
                      prefix={key}
                      values={sectionValues}
                      i18nPrefix="settings:fields"
                      actionsPlacement="affix"
                      onSave={(patch) => saveMutation.mutate({ body: { [key]: patch } })}
                      saving={saveMutation.isPending}
                    />
                  </Box>
                </Paper>
              );
            })}
          </Box>
        </Group>
      )}
    </Stack>
  );
}
