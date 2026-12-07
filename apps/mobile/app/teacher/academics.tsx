/**
 * Teacher Academics — mirrors the Academics tab of Teacher App.dc.html:
 * timetable, syllabus progress, homework-to-review and the school calendar.
 *
 * DATA HONESTY: MY ASSIGNMENT, THIS MONTH and SCHOOL CALENDAR are live.
 * Timetable, syllabus progress and homework-to-review have no mobile endpoint
 * yet (Phase 2 backlog), so those three sections render an honest EmptyState.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Badge, BottomSheet, Card, DSText, EmptyState, ErrorState, Icon, ListRow,
  PillButton, ProgressRow, PageTitle, SectionCard, SkeletonPage, TextField, TonalTile,
  useToast, type IconName
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { useTeacherAttendanceData } from "@/lib/useTeacherAttendanceData";
import { TeacherShell } from "@/features/teacher/shell";
import {
  createTeacherLessonPlan,
  getTeacherAssignments,
  getTeacherLessonPlans,
  getTeacherTimetable,
  updateTeacherLessonPlanStatus,
  type LessonPlanItem,
  type TeacherAssignmentItem,
  type TimetableEntryItem
} from "@/features/teacher/api";
import { localDateKey, useAttendanceSummary } from "@/features/teacher/hooks";
import { formatSafeDate } from "@/lib/text";
import { auth } from "@/lib/firebase";

export default function TeacherAcademicsRoute() {
  return (
    <TeacherShell>
      <TeacherAcademics />
    </TeacherShell>
  );
}

function TeacherAcademics() {
  const { t } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { teacher, records, holidays, loading, error, refresh } = useTeacherAttendanceData();
  const summary = useAttendanceSummary(records);

  const [assignments, setAssignments] = useState<TeacherAssignmentItem[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntryItem[]>([]);
  const [lessonPlans, setLessonPlans] = useState<LessonPlanItem[]>([]);
  const [extraLoading, setExtraLoading] = useState(true);
  const [planOpen, setPlanOpen] = useState(false);
  const [planClass, setPlanClass] = useState("");
  const [planSection, setPlanSection] = useState("");
  const [planSubject, setPlanSubject] = useState("");
  const [planTopic, setPlanTopic] = useState("");
  const [planDate, setPlanDate] = useState(localDateKey());
  const [planSaving, setPlanSaving] = useState(false);

  const loadAcademics = useCallback(async () => {
    setExtraLoading(true);
    try {
      const todayDow = new Date().getDay();
      const [assignRes, ttRes, plansRes] = await Promise.all([
        getTeacherAssignments().catch(() => ({ teacherName: "", assignments: [] })),
        getTeacherTimetable(todayDow).catch(() => []),
        getTeacherLessonPlans().catch(() => [])
      ]);
      setAssignments(assignRes.assignments);
      setTimetable(ttRes);
      setLessonPlans(plansRes);
      const firstAssign = assignRes.assignments[0];
      if (firstAssign) {
        setPlanClass((prev) => prev || firstAssign.className);
        setPlanSection((prev) => prev || firstAssign.section || "A");
        setPlanSubject((prev) => prev || firstAssign.subjectName || teacher?.subject || "");
      }
    } finally {
      setExtraLoading(false);
    }
  }, [teacher?.subject]);

  useEffect(() => {
    void loadAcademics();
  }, [loadAcademics]);

  const myUid = auth.currentUser?.uid ?? "";
  const myTimetable = useMemo(() => {
    const teacherNameLower = String(teacher?.fullName ?? "").trim().toLowerCase();
    const filtered = timetable.filter((entry) => {
      if (teacher?.id && entry.teacherId === teacher.id) return true;
      if (teacherNameLower && String(entry.teacherName ?? "").trim().toLowerCase() === teacherNameLower) return true;
      return assignments.some(
        (a) => a.className === entry.className && (!a.section || !entry.section || a.section === entry.section)
      );
    });
    return (filtered.length > 0 ? filtered : timetable).slice(0, 8);
  }, [assignments, teacher?.fullName, teacher?.id, timetable]);

  const myPlans = useMemo(
    () =>
      lessonPlans
        .filter((p) => !myUid || !p.createdBy || p.createdBy === myUid)
        .slice(0, 6),
    [lessonPlans, myUid]
  );

  const submitPlan = async () => {
    if (planSaving) return;
    if (!planClass.trim() || !planSubject.trim() || !planTopic.trim()) {
      toast.show("Class, subject and topic are required");
      return;
    }
    setPlanSaving(true);
    try {
      await createTeacherLessonPlan({
        className: planClass.trim(),
        section: planSection.trim() || undefined,
        subject: planSubject.trim(),
        topic: planTopic.trim(),
        date: planDate.trim() || localDateKey()
      });
      toast.show("Lesson plan saved ✓");
      setPlanTopic("");
      setPlanOpen(false);
      void loadAcademics();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to save lesson plan");
    } finally {
      setPlanSaving(false);
    }
  };

  const togglePlanDone = async (plan: LessonPlanItem) => {
    const next = plan.status === "completed" ? "planned" : "completed";
    try {
      await updateTeacherLessonPlanStatus(plan.id, next);
      toast.show(next === "completed" ? "Marked completed ✓" : "Reopened plan");
      void loadAcademics();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Unable to update lesson plan");
    }
  };

  const HOLIDAY_TONE: Record<string, { bg: string; fg: string; icon: IconName }> = {
    school: { bg: t.tint, fg: t.blue, icon: "event" },
    public: { bg: t.badBg, fg: t.bad, icon: "campaign" },
    exam: { bg: t.warnBg, fg: t.warn, icon: "school" },
    other: { bg: t.tint, fg: t.mute, icon: "event" },
    management_declared: { bg: t.warnBg, fg: t.warn, icon: "beach-access" }
  };

  const upcoming = useMemo(() => {
    const today = localDateKey();
    return holidays
      .filter((h) => h.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 6);
  }, [holidays]);

  if (loading && !teacher) return <SkeletonPage />;
  if (error && !teacher) return <ErrorState message={error} onRetry={refresh} />;

  const workingDays = records.length;

  return (
    <>
    <FlatList
      data={upcoming}
      keyExtractor={(item) => item.id ?? `${item.date}-${item.title}`}
      renderItem={({ item: holiday }) => {
        const tone = HOLIDAY_TONE[holiday.type] ?? HOLIDAY_TONE.school;
        return (
          <ListRow
            leading={<TonalTile bg={tone.bg}><Icon name={tone.icon} size={19} tint={tone.fg} /></TonalTile>}
            title={holiday.title}
            subtitle={formatSafeDate(holiday.date, {
              weekday: "long",
              day: "numeric",
              month: "long"
            })}
          />
        );
      }}
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View style={styles.header}>
          <PageTitle>Academics</PageTitle>

          {/* teacher assignment */}
          <SectionCard heading="MY ASSIGNMENT">
            <ListRow
              leading={<TonalTile bg={t.tint}><Icon name="school" size={19} tint={t.blue} /></TonalTile>}
              title={teacher?.subject ?? "Subject not set"}
              subtitle={teacher?.employeeId ? `Employee ${teacher.employeeId}` : "Assigned by the school office"}
            />
            {teacher?.employmentType ? (
              <ListRow
                leading={<TonalTile bg={t.tint}><Icon name="badge" size={19} tint={t.mute} /></TonalTile>}
                title={teacher.employmentType.replace(/_/g, " ")}
                subtitle="Employment type"
              />
            ) : null}
          </SectionCard>

          {/* month progress */}
          <Card style={{ gap: space.md }}>
            <DSText variant="overline">THIS MONTH</DSText>
            <ProgressRow
              label="Attendance"
              percent={summary.percentage}
              valueLabel={`${summary.percentage}%`}
              tint={summary.percentage >= 90 ? t.ok : t.warn}
            />
            <ProgressRow
              label="Days recorded"
              percent={workingDays === 0 ? 0 : (summary.present / workingDays) * 100}
              valueLabel={`${summary.present} / ${workingDays}`}
            />
          </Card>

          {/* homework & daily classwork */}
          <SectionCard heading="CLASSROOM & SELF-SERVICE">
            <ListRow
              leading={<TonalTile bg={t.okBg}><Icon name="fact-check" size={19} tint={t.ok} /></TonalTile>}
              title="Student daily roll call"
              subtitle="Mark Present / Absent / Late (alerts parents)"
              chevron
              onPress={() => router.push("/teacher/student-attendance" as never)}
            />
            <ListRow
              leading={<TonalTile bg={t.tint}><Icon name="menu-book" size={19} tint={t.blue} /></TonalTile>}
              title="Post homework"
              subtitle="Parents are notified automatically"
              chevron
              onPress={() => router.push("/teacher/homework" as never)}
            />
            <ListRow
              leading={<TonalTile bg={t.warnBg}><Icon name="event-busy" size={19} tint={t.warn} /></TonalTile>}
              title="Leave requests"
              subtitle="Apply for leave and track approvals"
              chevron
              onPress={() => router.push("/teacher/leaves" as never)}
            />
            <ListRow
              leading={<TonalTile bg={t.okBg}><Icon name="payments" size={19} tint={t.ok} /></TonalTile>}
              title="Monthly salary slip"
              subtitle="Payslip breakdown, CL & deductions"
              chevron
              onPress={() => router.push("/teacher/salary" as never)}
            />
          </SectionCard>

          {/* exams — timetables live on the Exams screen */}
          <SectionCard heading="EXAM TIMETABLES & ONLINE MCQ">
            <ListRow
              leading={<TonalTile bg={t.tint}><Icon name="school" size={19} tint={t.blue} /></TonalTile>}
              title="View exam timetables"
              subtitle="Offline datesheets & online MCQ tests"
              chevron
              onPress={() => router.push("/teacher/exams" as never)}
            />
          </SectionCard>

          {/* assigned classes */}
          {assignments.length > 0 ? (
            <SectionCard heading="ASSIGNED CLASSES">
              {assignments.slice(0, 6).map((item) => (
                <ListRow
                  key={item.id}
                  leading={<TonalTile bg={t.tint}><Icon name="class" size={19} tint={t.blue} /></TonalTile>}
                  title={`Class ${item.className}${item.section ? `-${item.section}` : ""}${item.subjectName ? ` · ${item.subjectName}` : ""}`}
                  subtitle={item.kind.replace(/_/g, " ").toUpperCase()}
                  trailing={item.periodsPerWeek ? <Badge label={`${item.periodsPerWeek}p/wk`} bg={t.tint} fg={t.blue} /> : undefined}
                />
              ))}
            </SectionCard>
          ) : null}

          {/* live timetable */}
          <SectionCard heading="TODAY’S TIMETABLE">
            {myTimetable.length > 0 ? (
              myTimetable.map((slot) => (
                <ListRow
                  key={slot.id}
                  leading={<TonalTile bg={t.tint}><DSText variant="bodyMedium" tint={t.blue}>{`P${slot.periodNumber}`}</DSText></TonalTile>}
                  title={`${slot.subject} · Class ${slot.className}${slot.section ? `-${slot.section}` : ""}`}
                  subtitle={[slot.startTime && slot.endTime ? `${slot.startTime}–${slot.endTime}` : "", slot.room ? `Room ${slot.room}` : ""].filter(Boolean).join(" · ") || "Scheduled period"}
                />
              ))
            ) : (
              <EmptyState icon="event" label={extraLoading ? "Loading today's timetable…" : "No timetable periods scheduled for today."} />
            )}
          </SectionCard>

          {/* lesson plans */}
          <SectionCard
            heading="LESSON PLANS"
            trailing={<PillButton label="+ Plan" icon="add" onPress={() => setPlanOpen(true)} />}
          >
            {myPlans.length > 0 ? (
              myPlans.map((plan) => (
                <ListRow
                  key={plan.id}
                  leading={
                    <TonalTile bg={plan.status === "completed" ? t.okBg : t.warnBg}>
                      <Icon name={plan.status === "completed" ? "check-circle" : "menu-book"} size={19} tint={plan.status === "completed" ? t.ok : t.warn} />
                    </TonalTile>
                  }
                  title={`${plan.topic} (${plan.subject})`}
                  subtitle={`Class ${plan.className}${plan.section ? `-${plan.section}` : ""} · ${plan.date}`}
                  onPress={() => void togglePlanDone(plan)}
                  trailing={
                    <Badge
                      label={plan.status.toUpperCase()}
                      bg={plan.status === "completed" ? t.okBg : t.tint}
                      fg={plan.status === "completed" ? t.ok : t.blue}
                    />
                  }
                />
              ))
            ) : (
              <EmptyState icon="menu-book" label={extraLoading ? "Loading lesson plans…" : "Tap + Plan to add your first lesson plan."} />
            )}
          </SectionCard>

          <DSText variant="overline">SCHOOL CALENDAR</DSText>
        </View>
      }
      ListEmptyComponent={
        <DSText variant="label">No holidays scheduled in the coming weeks.</DSText>
      }
      ListFooterComponent={<View style={{ height: space.xs }} />}
      initialNumToRender={12}
      maxToRenderPerBatch={12}
      windowSize={7}
      removeClippedSubviews={true}
      refreshControl={<RefreshControl refreshing={loading || extraLoading} onRefresh={() => { refresh(); void loadAcademics(); }} tintColor={t.blue} />}
    />

    <BottomSheet
      visible={planOpen}
      title="Add Lesson Plan"
      onClose={() => setPlanOpen(false)}
      primaryLabel={planSaving ? "Saving…" : "Save Lesson Plan"}
      primaryDisabled={planSaving}
      onPrimary={() => void submitPlan()}
    >
      <View style={{ gap: space.sm }}>
        <TextField value={planClass} onChangeText={setPlanClass} placeholder="Class (e.g. 6)" accessibilityLabel="Lesson class" />
        <TextField value={planSection} onChangeText={setPlanSection} placeholder="Section (optional, e.g. A)" accessibilityLabel="Lesson section" />
        <TextField value={planSubject} onChangeText={setPlanSubject} placeholder="Subject" autoCapitalize="words" accessibilityLabel="Lesson subject" />
        <TextField value={planTopic} onChangeText={setPlanTopic} placeholder="Chapter / Topic" autoCapitalize="sentences" accessibilityLabel="Lesson topic" />
        <TextField value={planDate} onChangeText={setPlanDate} placeholder="Date (YYYY-MM-DD)" accessibilityLabel="Lesson date" />
      </View>
    </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  header: { gap: 14 }
});
