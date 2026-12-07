/**
 * Teacher Home — implements the Home tab of the approved Teacher App design
 * (Teacher App.dc.html): greeting, check-in hero, today's classes, tasks,
 * quick actions, month stats and notices.
 *
 * DATA HONESTY: attendance figures, the school calendar and principal-assigned
 * tasks are live. The timetable has no mobile endpoint yet, so that section
 * renders a clearly-labelled placeholder until it lands.
 */
import React from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  Avatar, DSText, EmptyState, ErrorState, Hero, Icon, ListRow, SkeletonPage,
  PillButton, PressableScale, ScreenHeader, SectionCard, StatTile, TonalTile, useToast
} from "@/design-system/components";
import { radius, space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { useMobileSession } from "@/lib/mobileSession";
import { useTeacherAttendanceData } from "@/lib/useTeacherAttendanceData";
import { TeacherShell } from "@/features/teacher/shell";
import { useTasks } from "@/features/admin/hooks";
import { getTeacherTimetable, type TimetableEntryItem } from "@/features/teacher/api";
import { asText, formatSafeDate } from "@/lib/text";
import {
  dateLabel, formatTime, greeting, initials, localDateKey, statusTone, useAttendanceSummary
} from "@/features/teacher/hooks";

const QUICK_ACTIONS = [
  { key: "attendance", icon: "how-to-reg" as const, label: "Self Attend.", href: "/teacher/attendance", tone: "success" as const },
  { key: "face", icon: "face" as const, label: "Face Attend.", href: "/teacher/face", tone: "info" as const },
  { key: "rollcall", icon: "fact-check" as const, label: "Student Roll", href: "/teacher/student-attendance", tone: "info" as const },
  { key: "academics", icon: "menu-book" as const, label: "Academics", href: "/teacher/academics", tone: "warning" as const },
  { key: "leaves", icon: "event-busy" as const, label: "Apply Leave", href: "/teacher/leaves", tone: "error" as const },
  { key: "tasks", icon: "task-alt" as const, label: "Tasks", href: "/teacher/tasks", tone: "info" as const },
  { key: "salary", icon: "payments" as const, label: "Salary Slip", href: "/teacher/salary", tone: "success" as const }
];

const QUICK_TONE = {
  success: { bg: "okBg", fg: "ok" },
  warning: { bg: "warnBg", fg: "warn" },
  info: { bg: "tint", fg: "blue" },
  error: { bg: "badBg", fg: "bad" }
} as const;

export default function TeacherHomeRoute() {
  return (
    <TeacherShell>
      <TeacherHome />
    </TeacherShell>
  );
}

function TeacherHome() {
  const { t } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { profile } = useMobileSession();
  const { teacher, records, holidays, loading, error, refresh } = useTeacherAttendanceData();
  const summary = useAttendanceSummary(records);
  const teacherId = teacher?.id ?? profile?.teacherId ?? "";
  const { tasks, loading: tasksLoading, refresh: refreshTasks } = useTasks(teacherId);
  const [todayClasses, setTodayClasses] = React.useState<TimetableEntryItem[]>([]);

  React.useEffect(() => {
    let active = true;
    const todayDow = new Date().getDay();
    void getTeacherTimetable(todayDow)
      .then((entries) => {
        if (!active) return;
        const tName = String(teacher?.fullName ?? "").trim().toLowerCase();
        const mine = entries.filter(
          (e) => (teacherId && e.teacherId === teacherId) || (tName && String(e.teacherName ?? "").trim().toLowerCase() === tName)
        );
        setTodayClasses(mine.slice(0, 3));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [teacher?.fullName, teacherId]);

  const openTasks = React.useMemo(
    () => tasks.filter((task) => task.status === "assigned").slice(0, 2),
    [tasks]
  );

  if (loading && !teacher) return <SkeletonPage />;
  if (error && !teacher) return <ErrorState message={error} onRetry={refresh} />;

  const name = teacher?.fullName ?? profile?.displayName ?? "Teacher";
  const today = statusTone(summary.today?.status);
  const todayKey = localDateKey();
  const nextHoliday = holidays
    .filter((h) => h.date >= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={loading || tasksLoading}
          onRefresh={() => { refresh(); void refreshTasks(); }}
          tintColor={t.blue}
        />
      }
    >
      <ScreenHeader
        eyebrow={`${greeting()} · ${dateLabel()}`}
        title={name}
        trailing={
          <View style={styles.headerActions}>
            <PressableScale
              accessibilityLabel="Notifications"
              onPress={() => router.push("/teacher/inbox" as never)}
              style={[styles.bell, { backgroundColor: t.card, borderColor: t.line }]}
            >
              <Icon name="notifications" size={21} tint={t.mute} />
            </PressableScale>
            <PressableScale accessibilityLabel="Profile" onPress={() => router.push("/teacher/profile" as never)}>
              <Avatar label={initials(name)} size={42} />
            </PressableScale>
          </View>
        }
      />

      {/* check-in hero */}
      {summary.checkedIn ? (
        <Hero tone="success">
          <TonalTile bg={t.card} size={40}>
            <Icon name="check" size={22} tint={t.ok} />
          </TonalTile>
          <View style={{ flex: 1, minWidth: 0 }}>
            <DSText variant="bodyMedium" tint={t.ink}>
              Checked in · {formatTime(summary.today?.checkInTime)}
            </DSText>
            <DSText variant="label" tint={t.ok}>{today.label} today</DSText>
          </View>
          <PillButton
            label="Check out"
            bg={t.card}
            fg={t.ok}
            onPress={() => router.push("/teacher/attendance" as never)}
          />
        </Hero>
      ) : (
        <LinearGradient
          colors={[t.heroFrom, t.heroMid, t.heroTo]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <DSText variant="title" tint="#FFFFFF">
              {summary.checkedOut ? "Day complete" : "You haven’t checked in"}
            </DSText>
            <DSText variant="label" tint="rgba(255,255,255,0.85)" style={{ marginTop: 3 }}>
              {summary.checkedOut
                ? `Checked out at ${formatTime(summary.today?.checkOutTime)}`
                : `Location is verified before attendance is saved · ${dateLabel()}`}
            </DSText>
          </View>
          <PillButton
            label={summary.checkedOut ? "View" : "Check in"}
            bg="#FFFFFF"
            fg={t.blue}
            onPress={() => router.push("/teacher/attendance" as never)}
          />
        </LinearGradient>
      )}

      {/* today's classes — live timetable */}
      <SectionCard
        heading="TODAY’S CLASSES"
        trailing={
          <PressableScale accessibilityLabel="Open timetable" onPress={() => router.push("/teacher/academics" as never)}>
            <DSText variant="bodyMedium" tint={t.blue}>Timetable</DSText>
          </PressableScale>
        }
      >
        {todayClasses.length > 0 ? (
          todayClasses.map((slot) => (
            <ListRow
              key={slot.id}
              leading={<TonalTile bg={t.tint}><DSText variant="bodyMedium" tint={t.blue}>{`P${slot.periodNumber}`}</DSText></TonalTile>}
              title={`${slot.subject} · Class ${slot.className}${slot.section ? `-${slot.section}` : ""}`}
              subtitle={slot.startTime && slot.endTime ? `${slot.startTime}–${slot.endTime}` : "Scheduled period"}
              onPress={() => router.push("/teacher/academics" as never)}
            />
          ))
        ) : (
          <EmptyState icon="event" label="No timetable periods scheduled for today." />
        )}
      </SectionCard>

      {/* tasks — live assignments from the principal/admin */}
      <SectionCard
        heading="TASKS"
        trailing={
          <PressableScale accessibilityLabel="View all tasks" onPress={() => router.push("/teacher/tasks" as never)}>
            <DSText variant="bodyMedium" tint={t.blue}>View all</DSText>
          </PressableScale>
        }
      >
        {openTasks.length > 0 ? (
          openTasks.map((task) => (
            <ListRow
              key={task.id}
              leading={
                <TonalTile bg={t.warnBg}>
                  <Icon name="assignment" size={19} tint={t.warn} />
                </TonalTile>
              }
              title={asText(task.title) || "Task"}
              subtitle={task.dueDate ? `Due ${asText(task.dueDate)}` : "No due date"}
              chevron
              onPress={() => router.push("/teacher/tasks" as never)}
            />
          ))
        ) : tasksLoading ? (
          <DSText variant="label" tint={t.mute}>Loading tasks…</DSText>
        ) : (
          <EmptyState icon="task-alt" label="No tasks assigned to you right now." />
        )}
      </SectionCard>

      {/* quick actions */}
      <View style={styles.quickGrid}>
        {QUICK_ACTIONS.map((action) => {
          const tile = QUICK_TONE[action.tone];
          return (
            <PressableScale
              key={action.key}
              accessibilityLabel={action.label}
              onPress={() => router.push(action.href as never)}
              style={[styles.quickTile, { backgroundColor: t.card, borderColor: t.line }]}
            >
              <TonalTile bg={t[tile.bg]} size={40}>
                <Icon name={action.icon} size={22} tint={t[tile.fg]} />
              </TonalTile>
              <DSText variant="caption" tint={t.mute} style={{ fontWeight: "600" }}>{action.label}</DSText>
            </PressableScale>
          );
        })}
      </View>

      {/* month stats (live) */}
      <View style={styles.statRow}>
        <StatTile value={`${summary.percentage}%`} label="Attendance" tint={t.blue} />
        <StatTile value={summary.present} label="Present days" tint={t.ok} />
        <StatTile value={summary.late} label="Late marks" tint={summary.late > 0 ? t.warn : undefined} />
      </View>

      {/* notices & events (school calendar is live) */}
      <SectionCard heading="NOTICES & EVENTS">
        {nextHoliday ? (
          <ListRow
            leading={<TonalTile bg={t.badBg}><Icon name="campaign" size={19} tint={t.bad} /></TonalTile>}
            title={nextHoliday.title}
            subtitle={formatSafeDate(nextHoliday.date, { weekday: "long", day: "numeric", month: "long" })}
          />
        ) : (
          <DSText variant="label">No notices right now.</DSText>
        )}
        <ListRow
          leading={<TonalTile bg={t.tint}><Icon name="event" size={19} tint={t.blue} /></TonalTile>}
          title="View full school calendar"
          subtitle="Holidays, exams and events"
          chevron
          onPress={() => router.push("/teacher/academics" as never)}
        />
      </SectionCard>

      <PressableScale
        accessibilityLabel="View attendance history"
        onPress={() => {
          router.push("/teacher/history" as never);
          toast.show("Opening your attendance history");
        }}
        style={[styles.cta, { borderColor: t.faint }]}
      >
        <Icon name="history" size={18} tint={t.blue} />
        <DSText variant="bodyMedium" tint={t.blue}>View full history</DSText>
      </PressableScale>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: space.sm },
  bell: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  hero: {
    borderRadius: radius.xl,
    padding: space.lg,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 14
  },
  statRow: { flexDirection: "row", gap: 10 },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  quickTile: {
    width: "48%",
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.xs,
    alignItems: "center",
    gap: space.sm
  },
  cta: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: radius.lg,
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm
  }
});
