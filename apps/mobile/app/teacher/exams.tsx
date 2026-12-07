import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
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
import { TeacherShell } from "@/features/teacher/shell";
import {
  getTeacherExams,
  type TeacherExamItem,
  type TeacherOnlineExamItem
} from "@/features/teacher/api";
import { formatSafeDate } from "@/lib/text";

export default function TeacherExamsRoute() {
  return (
    <TeacherShell>
      <TeacherExamsScreen />
    </TeacherShell>
  );
}

function TeacherExamsScreen() {
  const { t } = useTheme();
  const [tab, setTab] = useState<"Offline Exams" | "Online MCQ">("Offline Exams");
  const [exams, setExams] = useState<TeacherExamItem[]>([]);
  const [onlineExams, setOnlineExams] = useState<TeacherOnlineExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getTeacherExams();
      setExams(res.exams);
      setOnlineExams(res.onlineExams);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load exams.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && exams.length === 0 && onlineExams.length === 0) return <SkeletonPage />;
  if (error && exams.length === 0 && onlineExams.length === 0) {
    return <ErrorState message={error} onRetry={load} />;
  }

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
    >
      <PageTitle>Exam Schedules</PageTitle>
      <DSText variant="label">Published exam timetables and online MCQ tests</DSText>

      <FilterChips
        options={["Offline Exams", "Online MCQ"]}
        value={tab}
        onChange={(v) => setTab(v as "Offline Exams" | "Online MCQ")}
      />

      {tab === "Offline Exams" ? (
        exams.length === 0 ? (
          <Card>
            <EmptyState icon="school" label="No exams scheduled yet." />
          </Card>
        ) : (
          exams.map((exam) => (
            <SectionCard
              key={exam.id}
              heading={`CLASS ${exam.className} · ${String(exam.examType || "exam").replace(/_/g, " ").toUpperCase()}`}
              trailing={
                <Badge
                  label={exam.published ? "PUBLISHED" : "DRAFT"}
                  bg={exam.published ? t.okBg : t.warnBg}
                  fg={exam.published ? t.ok : t.warn}
                />
              }
            >
              <DSText variant="bodyMedium">{exam.name}</DSText>
              <DSText variant="caption">
                Starts {formatSafeDate(exam.startDate, { day: "numeric", month: "short", year: "numeric" })}
                {exam.endDate ? ` · Ends ${formatSafeDate(exam.endDate, { day: "numeric", month: "short" })}` : ""}
              </DSText>
              {Array.isArray(exam.timetable) && exam.timetable.length > 0 ? (
                exam.timetable.map((slot, idx) => (
                  <ListRow
                    key={`${exam.id}-${idx}`}
                    leading={<TonalTile bg={t.tint}><Icon name="event" size={18} tint={t.blue} /></TonalTile>}
                    title={slot.subject}
                    subtitle={`${slot.date} · ${slot.time}`}
                    trailing={slot.maxMarks ? <DSText variant="caption">{slot.maxMarks}m</DSText> : undefined}
                  />
                ))
              ) : (
                <DSText variant="caption" tint={t.faint}>No subject datesheet entries added yet.</DSText>
              )}
            </SectionCard>
          ))
        )
      ) : onlineExams.length === 0 ? (
        <Card>
          <EmptyState icon="quiz" label="No online MCQ exams scheduled." />
        </Card>
      ) : (
        onlineExams.map((exam) => (
          <SectionCard
            key={exam.id}
            heading={`CLASS ${exam.className} · ${exam.subject.toUpperCase()}`}
            trailing={
              <Badge
                label={exam.status.toUpperCase()}
                bg={exam.status === "published" ? t.okBg : t.warnBg}
                fg={exam.status === "published" ? t.ok : t.warn}
              />
            }
          >
            <DSText variant="bodyMedium">{exam.title}</DSText>
            <DSText variant="caption">
              {exam.questionCount ?? 0} questions · {exam.totalMarks ?? 0} marks · {exam.durationMinutes ?? 30} min
            </DSText>
          </SectionCard>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 }
});
