import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import {
  Badge,
  Card,
  DSText,
  EmptyState,
  ErrorState,
  FilterChips,
  Icon,
  ListRow,
  PageTitle,
  SectionCard,
  SkeletonPage,
  TonalTile
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { ParentShell } from "@/features/parent/shell";
import { ChildSwitcher } from "@/features/parent/ChildSwitcher";
import { useSelectChild, useSelectedChildId, useSelectedChildRaw } from "@/features/parent/SelectedChild";
import { useParentSummary } from "@/features/parent/hooks";
import {
  fetchPortalCalendar,
  type PortalCalendarExam,
  type PortalCalendarHoliday
} from "@/features/parent/api";
import { formatSafeDate } from "@/lib/text";

export default function ParentCalendarRoute() {
  return (
    <ParentShell>
      <ParentCalendarScreen />
    </ParentShell>
  );
}

function ParentCalendarScreen() {
  const { t } = useTheme();
  const rawChoice = useSelectedChildRaw();
  const { linkedStudents } = useParentSummary(rawChoice);
  const activeId = useSelectedChildId(linkedStudents);
  const select = useSelectChild();

  const [filter, setFilter] = useState<"All" | "Holidays" | "Exams">("All");
  const [holidays, setHolidays] = useState<PortalCalendarHoliday[]>([]);
  const [exams, setExams] = useState<PortalCalendarExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPortalCalendar(activeId, String(new Date().getFullYear()));
      setHolidays(res.holidays);
      setExams(res.exams);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load school calendar.");
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && holidays.length === 0 && exams.length === 0 && !error) return <SkeletonPage />;
  if (error && holidays.length === 0 && exams.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
    >
      <PageTitle>School Calendar</PageTitle>
      <DSText variant="label">Declared holidays, public breaks & exam schedules</DSText>

      <ChildSwitcher children={linkedStudents} selectedId={activeId} onSelect={select} />

      <FilterChips
        options={["All", "Holidays", "Exams"]}
        value={filter}
        onChange={(v) => setFilter(v as "All" | "Holidays" | "Exams")}
      />

      {filter !== "Exams" ? (
        <SectionCard heading={`HOLIDAYS (${holidays.length})`}>
          {holidays.length === 0 ? (
            <EmptyState icon="event" label="No holidays listed for this year yet." />
          ) : (
            holidays.map((h) => (
              <ListRow
                key={h.id}
                leading={
                  <TonalTile bg={h.type === "management_declared" ? t.warnBg : t.tint}>
                    <Icon name={h.type === "management_declared" ? "campaign" : "event"} size={19} tint={h.type === "management_declared" ? t.warn : t.blue} />
                  </TonalTile>
                }
                title={h.title}
                subtitle={formatSafeDate(h.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                trailing={<Badge label={h.type.replace(/_/g, " ").toUpperCase()} bg={t.tint} fg={t.blue} />}
              />
            ))
          )}
        </SectionCard>
      ) : null}

      {filter !== "Holidays" ? (
        <SectionCard heading={`EXAMS (${exams.length})`}>
          {exams.length === 0 ? (
            <Card>
              <EmptyState icon="school" label="No upcoming exam schedules." />
            </Card>
          ) : (
            exams.map((ex) => (
              <ListRow
                key={ex.id}
                leading={<TonalTile bg={t.okBg}><Icon name="school" size={19} tint={t.ok} /></TonalTile>}
                title={`${ex.title}${ex.className ? ` · Class ${ex.className}` : ""}`}
                subtitle={`${formatSafeDate(ex.startDate, { day: "numeric", month: "short" })}${ex.endDate ? ` – ${formatSafeDate(ex.endDate, { day: "numeric", month: "short" })}` : ""}`}
              />
            ))
          )}
        </SectionCard>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 }
});
