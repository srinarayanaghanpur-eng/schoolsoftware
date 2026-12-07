import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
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
  PillButton,
  ProgressRow,
  SectionCard,
  SkeletonPage,
  StatTile,
  TonalTile
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { ParentShell } from "@/features/parent/shell";
import { ChildSwitcher } from "@/features/parent/ChildSwitcher";
import { useSelectChild, useSelectedChildId, useSelectedChildRaw } from "@/features/parent/SelectedChild";
import { useParentSummary } from "@/features/parent/hooks";
import { fetchPortalExamsDetail, type PortalExamDetailResponse } from "@/features/parent/api";
import { formatSafeDate } from "@/lib/text";

export default function ParentExamsRoute() {
  return (
    <ParentShell>
      <ParentExamsScreen />
    </ParentShell>
  );
}

function ParentExamsScreen() {
  const { t } = useTheme();
  const router = useRouter();
  const rawChoice = useSelectedChildRaw();
  const { linkedStudents } = useParentSummary(rawChoice);
  const activeId = useSelectedChildId(linkedStudents);
  const select = useSelectChild();

  const [tab, setTab] = useState<"Report Card" | "Datesheets">("Report Card");
  const [data, setData] = useState<PortalExamDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchPortalExamsDetail(activeId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load exam report card.");
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonPage />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;

  const marks = data?.marks ?? [];
  const performance = data?.subjectPerformance ?? [];
  const exams = data?.exams ?? [];
  const totalObtained = marks.reduce((sum, m) => sum + Number(m.marksObtained || 0), 0);
  const totalMax = marks.reduce((sum, m) => sum + Number(m.maxMarks || 0), 0);
  const overallPct = totalMax > 0 ? Math.round((totalObtained / totalMax) * 100) : 0;

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <PageTitle>Exams & Marks</PageTitle>
          <DSText variant="label">Report card, subject averages & timetables</DSText>
        </View>
        <PillButton
          label="Online MCQ"
          icon="quiz"
          onPress={() => router.push("/parent/online-exams" as never)}
        />
      </View>

      <ChildSwitcher children={linkedStudents} selectedId={activeId} onSelect={select} />

      <View style={styles.statRow}>
        <StatTile value={`${overallPct}%`} label="Overall" tint={overallPct >= 75 ? t.ok : t.warn} />
        <StatTile value={`${totalObtained}/${totalMax}`} label="Marks scored" tint={t.blue} />
        <StatTile value={exams.length} label="Exams" tint={t.blue} />
      </View>

      <FilterChips
        options={["Report Card", "Datesheets"]}
        value={tab}
        onChange={(v) => setTab(v as "Report Card" | "Datesheets")}
      />

      {tab === "Report Card" ? (
        <>
          {performance.length > 0 ? (
            <SectionCard heading="SUBJECT PERFORMANCE">
              {performance.map((sub) => (
                <ProgressRow
                  key={sub.subject}
                  label={sub.subject}
                  percent={sub.percentage}
                  valueLabel={`${sub.obtained}/${sub.total} (${sub.percentage}%)`}
                  tint={sub.percentage >= 75 ? t.ok : sub.percentage >= 50 ? t.warn : t.bad}
                />
              ))}
            </SectionCard>
          ) : null}

          <SectionCard heading="EXAM MARKS">
            {marks.length === 0 ? (
              <EmptyState icon="description" label="Published exam marks will appear here once declared." />
            ) : (
              marks.map((mark) => (
                <ListRow
                  key={mark.id}
                  leading={
                    <TonalTile bg={t.tint}>
                      <Icon name="grading" size={19} tint={t.blue} />
                    </TonalTile>
                  }
                  title={`${mark.subject} · ${mark.examName}`}
                  subtitle={mark.remarks || `Max ${mark.maxMarks}`}
                  trailing={
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <DSText variant="bodyMedium">{`${mark.marksObtained}/${mark.maxMarks}`}</DSText>
                      {mark.grade ? <Badge label={mark.grade} bg={t.okBg} fg={t.ok} /> : null}
                    </View>
                  }
                />
              ))
            )}
          </SectionCard>
        </>
      ) : exams.length === 0 ? (
        <Card>
          <EmptyState icon="event" label="No published exam datesheets yet." />
        </Card>
      ) : (
        exams.map((exam) => (
          <SectionCard
            key={exam.id}
            heading={`${exam.name || "Exam"} · ${String(exam.examType || "exam").toUpperCase()}`}
            trailing={
              <PillButton
                label="Hall Ticket"
                onPress={() => router.push("/parent/hall-ticket" as never)}
              />
            }
          >
            <DSText variant="caption">
              {exam.startDate ? formatSafeDate(exam.startDate, { day: "numeric", month: "short", year: "numeric" }) : ""}
              {exam.endDate ? ` – ${formatSafeDate(exam.endDate, { day: "numeric", month: "short" })}` : ""}
            </DSText>
            {Array.isArray(exam.timetable) && exam.timetable.length > 0 ? (
              exam.timetable.map((slot, idx) => (
                <ListRow
                  key={`${exam.id}-${idx}`}
                  leading={<TonalTile bg={t.tint}><Icon name="event" size={18} tint={t.blue} /></TonalTile>}
                  title={slot.subject || "Subject"}
                  subtitle={`${slot.date || ""} · ${slot.time || ""}`}
                  trailing={slot.maxMarks ? <DSText variant="caption">{`${slot.maxMarks}m`}</DSText> : undefined}
                />
              ))
            ) : (
              <DSText variant="label">Subject timetable will be published soon.</DSText>
            )}
          </SectionCard>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  statRow: { flexDirection: "row", gap: 10 }
});
