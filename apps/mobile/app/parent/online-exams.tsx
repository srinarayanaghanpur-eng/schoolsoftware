import React, { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  Badge,
  BottomSheet,
  Card,
  DSText,
  EmptyState,
  ErrorState,
  Icon,
  ListRow,
  PageTitle,
  PillButton,
  SectionCard,
  SkeletonPage,
  TonalTile,
  useToast
} from "@/design-system/components";
import { radius, space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { ParentShell } from "@/features/parent/shell";
import { ChildSwitcher } from "@/features/parent/ChildSwitcher";
import { useSelectChild, useSelectedChildId, useSelectedChildRaw } from "@/features/parent/SelectedChild";
import { useParentSummary } from "@/features/parent/hooks";
import {
  fetchOnlineExamPaper,
  fetchOnlineExams,
  submitOnlineExam,
  type PortalOnlineExamAttempt,
  type PortalOnlineExamItem,
  type PortalOnlineExamQuestion
} from "@/features/parent/api";

export default function ParentOnlineExamsRoute() {
  return (
    <ParentShell>
      <ParentOnlineExamsScreen />
    </ParentShell>
  );
}

function ParentOnlineExamsScreen() {
  const { t } = useTheme();
  const toast = useToast();
  const rawChoice = useSelectedChildRaw();
  const { linkedStudents } = useParentSummary(rawChoice);
  const activeId = useSelectedChildId(linkedStudents);
  const select = useSelectChild();

  const [exams, setExams] = useState<PortalOnlineExamItem[]>([]);
  const [attempts, setAttempts] = useState<PortalOnlineExamAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active MCQ test sheet
  const [activeExam, setActiveExam] = useState<PortalOnlineExamItem | null>(null);
  const [questions, setQuestions] = useState<PortalOnlineExamQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [loadingPaper, setLoadingPaper] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchOnlineExams(activeId);
      setExams(res.exams);
      setAttempts(res.attempts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load online exams.");
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const startExam = async (exam: PortalOnlineExamItem) => {
    if (!activeId || loadingPaper) return;
    setLoadingPaper(true);
    try {
      const res = await fetchOnlineExamPaper(exam.id, activeId);
      if (res.alreadySubmitted) {
        toast.show("Already submitted");
        void load();
        return;
      }
      setActiveExam(res.exam);
      setQuestions(res.questions ?? []);
      setAnswers({});
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Unable to open exam");
    } finally {
      setLoadingPaper(false);
    }
  };

  const handleSubmit = async () => {
    if (!activeExam || !activeId || submitting) return;
    setSubmitting(true);
    try {
      const res = await submitOnlineExam(activeExam.id, { studentId: activeId, answers });
      const r = res.result as { obtainedMarks?: number; totalMarks?: number } | undefined;
      toast.show(
        r ? `Submitted! Score ${r.obtainedMarks ?? 0}/${r.totalMarks ?? activeExam.totalMarks}` : "Exam submitted ✓"
      );
      setActiveExam(null);
      setQuestions([]);
      setAnswers({});
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to submit exam.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && exams.length === 0 && !error) return <SkeletonPage />;
  if (error && exams.length === 0) return <ErrorState message={error} onRetry={load} />;

  const attemptByExam = new Map(attempts.map((a) => [a.examId, a]));

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
      >
        <PageTitle>Online MCQ Exams</PageTitle>
        <DSText variant="label">Interactive timed tests & auto-graded scores</DSText>

        <ChildSwitcher children={linkedStudents} selectedId={activeId} onSelect={select} />

        <SectionCard heading={`AVAILABLE TESTS (${exams.length})`}>
          {exams.length === 0 ? (
            <EmptyState icon="quiz" label="No online MCQ exams published for your child's class yet." />
          ) : (
            exams.map((exam) => {
              const attempt = attemptByExam.get(exam.id);
              const isOpen = exam.window === "open" && !attempt;
              const badgeTone = attempt
                ? { bg: t.okBg, fg: t.ok, label: `SCORED ${attempt.obtainedMarks}/${attempt.totalMarks}` }
                : exam.window === "open"
                  ? { bg: t.okBg, fg: t.ok, label: "OPEN NOW" }
                  : exam.window === "upcoming"
                    ? { bg: t.warnBg, fg: t.warn, label: "UPCOMING" }
                    : { bg: t.badBg, fg: t.bad, label: "CLOSED" };

              return (
                <Card key={exam.id} style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <DSText variant="bodyMedium">{exam.title}</DSText>
                      <DSText variant="caption">
                        {exam.subject} · {exam.questionCount} Qs · {exam.totalMarks} marks · {exam.durationMinutes} min
                      </DSText>
                    </View>
                    <Badge label={badgeTone.label} bg={badgeTone.bg} fg={badgeTone.fg} />
                  </View>
                  {exam.description ? <DSText variant="label">{exam.description}</DSText> : null}
                  {isOpen ? (
                    <PillButton
                      label={loadingPaper ? "Loading…" : "Start Test"}
                      icon="play-arrow"
                      onPress={() => void startExam(exam)}
                    />
                  ) : null}
                </Card>
              );
            })
          )}
        </SectionCard>

        {attempts.length > 0 ? (
          <SectionCard heading="COMPLETED RESULTS">
            {attempts.map((a) => {
              const exam = exams.find((e) => e.id === a.examId);
              return (
                <ListRow
                  key={a.examId}
                  leading={<TonalTile bg={t.okBg}><Icon name="check-circle" size={19} tint={t.ok} /></TonalTile>}
                  title={exam?.title || "Online Exam"}
                  subtitle={`${a.percent}% scored`}
                  trailing={<Badge label={`${a.obtainedMarks}/${a.totalMarks}`} bg={t.okBg} fg={t.ok} />}
                />
              );
            })}
          </SectionCard>
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={Boolean(activeExam)}
        title={activeExam?.title ?? "Online Exam"}
        onClose={() => { if (!submitting) setActiveExam(null); }}
        primaryLabel={submitting ? "Submitting…" : "Submit Answers"}
        primaryDisabled={submitting || questions.length === 0}
        onPrimary={() => void handleSubmit()}
      >
        <View style={{ gap: space.md }}>
          <DSText variant="caption">
            {`${questions.length} questions · ${activeExam?.durationMinutes ?? 0} min · Answered ${Object.keys(answers).length}/${questions.length}`}
          </DSText>
          {questions.map((q, qIdx) => (
            <View key={q.id || String(qIdx)} style={[styles.qCard, { borderColor: t.line, backgroundColor: t.bg }]}>
              <DSText variant="bodyMedium">{`Q${qIdx + 1}. ${q.prompt}`}</DSText>
              <DSText variant="caption" tint={t.faint}>{`${q.marks} mark${q.marks === 1 ? "" : "s"}`}</DSText>
              <View style={{ gap: 6, marginTop: 4 }}>
                {q.options.map((opt, optIdx) => {
                  const selected = answers[q.id] === optIdx;
                  return (
                    <Pressable
                      key={optIdx}
                      onPress={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                      style={[
                        styles.optionRow,
                        {
                          borderColor: selected ? t.blue : t.line,
                          backgroundColor: selected ? t.tint : t.card
                        }
                      ]}
                    >
                      <DSText variant="body" tint={selected ? t.blue : t.ink}>
                        {`${String.fromCharCode(65 + optIdx)}. ${opt}`}
                      </DSText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  rowBetween: { flexDirection: "row", alignItems: "center", gap: 8 },
  qCard: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 4 },
  optionRow: { borderWidth: 1, borderRadius: radius.sm, paddingVertical: 8, paddingHorizontal: 10 }
});
