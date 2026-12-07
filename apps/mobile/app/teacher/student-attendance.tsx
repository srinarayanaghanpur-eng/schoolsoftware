import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  Badge,
  Card,
  DSText,
  EmptyState,
  ErrorState,
  FilterChips,
  Icon,
  PageTitle,
  PillButton,
  SectionCard,
  SkeletonPage,
  StatTile,
  TonalTile,
  useToast
} from "@/design-system/components";
import { radius, space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { TeacherShell } from "@/features/teacher/shell";
import {
  getClassSectionsMap,
  getStudentAttendanceRoster,
  getTeacherAssignments,
  saveStudentAttendanceRoster,
  type StudentAttendanceRow,
  type StudentAttendanceStatusValue,
  type TeacherAssignmentItem
} from "@/features/teacher/api";
import { localDateKey } from "@/features/teacher/hooks";

const STATUS_CYCLE: Array<{ value: StudentAttendanceStatusValue; short: string }> = [
  { value: "present", short: "P" },
  { value: "absent", short: "A" },
  { value: "late", short: "L" },
  { value: "leave", short: "Lv" }
];

export default function TeacherStudentAttendanceRoute() {
  return (
    <TeacherShell>
      <TeacherStudentAttendanceScreen />
    </TeacherShell>
  );
}

function TeacherStudentAttendanceScreen() {
  const { t } = useTheme();
  const toast = useToast();
  const date = localDateKey();
  const [assignments, setAssignments] = useState<TeacherAssignmentItem[]>([]);
  const [assignmentsLoaded, setAssignmentsLoaded] = useState(false);
  const [sectionsMap, setSectionsMap] = useState<Record<string, string[]>>({});
  const [className, setClassName] = useState("");
  const [section, setSection] = useState("");
  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [locked, setLocked] = useState(false);
  const [submittedByName, setSubmittedByName] = useState("");
  const [dirty, setDirty] = useState<Record<string, StudentAttendanceStatusValue>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getTeacherAssignments().catch(() => ({ teacherName: "", assignments: [] as TeacherAssignmentItem[] })),
      getClassSectionsMap().catch(() => ({} as Record<string, string[]>))
    ]).then(([assignRes, secRes]) => {
      if (!active) return;
      setSectionsMap(secRes);
      setAssignments(assignRes.assignments);
      setAssignmentsLoaded(true);
      const primary =
        assignRes.assignments.find((a) => a.kind === "class_teacher") ?? assignRes.assignments[0];
      if (primary?.className) {
        setClassName(primary.className);
        const defaultSections = secRes[primary.className] ?? ["A"];
        setSection(primary.section?.trim() || defaultSections[0] || "A");
      } else {
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const assignedClasses = useMemo(
    () => Array.from(new Set(assignments.map((a) => a.className.trim()).filter(Boolean))),
    [assignments]
  );

  const availableSections = useMemo(() => {
    if (!className) return [];
    const matching = assignments.filter((a) => a.className.trim() === className);
    const hasOpenSection = matching.some((a) => !a.section?.trim());
    if (hasOpenSection) {
      return sectionsMap[className] ?? ["A", "B", "C"];
    }
    const explicit = Array.from(new Set(matching.map((a) => (a.section ?? "").trim()).filter(Boolean)));
    return explicit.length > 0 ? explicit : sectionsMap[className] ?? ["A"];
  }, [assignments, className, sectionsMap]);

  useEffect(() => {
    if (availableSections.length > 0 && !availableSections.includes(section)) {
      setSection(availableSections[0]);
    }
  }, [availableSections, section]);

  const loadRoster = useCallback(async () => {
    if (!assignmentsLoaded || assignedClasses.length === 0 || !className || !section) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getStudentAttendanceRoster({
        date,
        className,
        section
      });
      setRows(res.students);
      setLocked(res.locked || res.students.some((r) => Boolean(r.status)));
      setSubmittedByName(res.submittedByName ?? "");
      setDirty({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load student roster.");
    } finally {
      setLoading(false);
    }
  }, [assignedClasses.length, assignmentsLoaded, className, date, section]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const effectiveStatus = (row: StudentAttendanceRow): StudentAttendanceStatusValue =>
    dirty[row.studentId] ?? (row.status || "present");

  const setStudentStatus = (studentId: string, nextStatus: StudentAttendanceStatusValue) => {
    if (locked || saving) return;
    setDirty((prev) => ({ ...prev, [studentId]: nextStatus }));
  };

  const markAllPresent = () => {
    if (locked || saving) return;
    const next: Record<string, StudentAttendanceStatusValue> = {};
    for (const row of rows) {
      next[row.studentId] = "present";
    }
    setDirty(next);
  };

  const submit = async () => {
    if (locked || saving || rows.length === 0 || !className || !section) return;
    setSaving(true);
    try {
      const records = rows.map((row) => ({
        studentId: row.studentId,
        status: effectiveStatus(row),
        remark: row.remark || ""
      }));
      const res = await saveStudentAttendanceRoster({
        date,
        className,
        section,
        records
      });
      setLocked(true);
      toast.show(`Attendance submitted & locked for today (${res.written} students) ✓`);
      void loadRoster();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to save attendance.");
    } finally {
      setSaving(false);
    }
  };

  const counts = rows.reduce(
    (acc, row) => {
      const st = effectiveStatus(row);
      if (st === "present") acc.present += 1;
      else if (st === "absent") acc.absent += 1;
      else if (st === "late") acc.late += 1;
      else acc.leave += 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0, leave: 0 }
  );

  if (assignmentsLoaded && assignedClasses.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <PageTitle>Roll Call</PageTitle>
        <EmptyState
          icon="lock"
          label="No class assigned yet. Only teachers assigned to a class can view or mark student attendance. Please contact the school office."
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadRoster} tintColor={t.blue} />}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <PageTitle>Roll Call</PageTitle>
          <DSText variant="label">Daily student attendance · Once per day · Assigned classes only</DSText>
        </View>
        {!locked ? (
          <PillButton
            label={saving ? "Saving…" : "Submit"}
            icon="check"
            disabled={saving || rows.length === 0}
            onPress={() => void submit()}
          />
        ) : (
          <Badge label="LOCKED TODAY" bg={t.okBg} fg={t.ok} />
        )}
      </View>

      <Card style={{ gap: space.sm }}>
        <DSText variant="overline">ASSIGNED CLASS, SECTION &amp; TODAY&apos;S DATE</DSText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <FilterChips options={assignedClasses} value={className} onChange={setClassName} />
        </ScrollView>
        <FilterChips options={availableSections} value={section} onChange={setSection} />
        <View style={[styles.dateChip, { backgroundColor: t.bg, borderColor: t.line }]}>
          <Icon name="today" size={16} tint={t.blue} />
          <DSText variant="bodyMedium">Date: {date} (Today only)</DSText>
        </View>
      </Card>

      {locked ? (
        <Card style={[styles.lockBanner, { backgroundColor: t.okBg, borderColor: t.ok }]}>
          <TonalTile bg={t.card} size={36}>
            <Icon name="lock" size={18} tint={t.ok} />
          </TonalTile>
          <View style={{ flex: 1 }}>
            <DSText variant="bodyMedium" tint={t.ok}>Submitted &amp; Locked for Today</DSText>
            <DSText variant="caption" tint={t.mute}>
              {submittedByName ? `Marked by ${submittedByName}. ` : ""}
              Student attendance can only be submitted once per day. Contact Admin for any correction.
            </DSText>
          </View>
        </Card>
      ) : null}

      <View style={styles.statRow}>
        <StatTile value={counts.present} label="Present" tint={t.ok} />
        <StatTile value={counts.absent} label="Absent" tint={t.bad} />
        <StatTile value={counts.late} label="Late" tint={t.warn} />
      </View>

      <SectionCard
        heading={`CLASS ${className}-${section} (${rows.length})`}
        trailing={
          !locked ? (
            <PillButton label="All Present" icon="done-all" bg={t.okBg} fg={t.ok} onPress={markAllPresent} />
          ) : undefined
        }
      >
        {loading && rows.length === 0 ? (
          <SkeletonPage />
        ) : error ? (
          <ErrorState message={error} onRetry={loadRoster} />
        ) : rows.length === 0 ? (
          <EmptyState icon="groups" label={`No students found in Class ${className}-${section}.`} />
        ) : (
          rows.map((row) => {
            const st = effectiveStatus(row);
            const tone =
              st === "present"
                ? { bg: t.okBg, fg: t.ok }
                : st === "absent"
                  ? { bg: t.badBg, fg: t.bad }
                  : st === "late"
                    ? { bg: t.warnBg, fg: t.warn }
                    : { bg: t.tint, fg: t.blue };
            return (
              <View key={row.studentId} style={[styles.studentRow, { borderBottomColor: t.line }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <DSText variant="bodyMedium" numberOfLines={1}>{row.studentName}</DSText>
                  <DSText variant="caption">
                    {row.rollNumber ? `Roll ${row.rollNumber}` : row.admissionNumber}
                    {row.status ? "" : " · Unmarked"}
                  </DSText>
                </View>
                <View style={styles.statusRow}>
                  {STATUS_CYCLE.map((opt) => {
                    const selected = st === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        disabled={locked || saving}
                        onPress={() => setStudentStatus(row.studentId, opt.value)}
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: selected ? tone.bg : t.bg,
                            borderColor: selected ? tone.fg : t.line,
                            opacity: locked && !selected ? 0.45 : 1
                          }
                        ]}
                      >
                        <DSText variant="caption" tint={selected ? tone.fg : t.mute} style={{ fontWeight: "700" }}>
                          {opt.short}
                        </DSText>
                      </Pressable>
                    );
                  })}
                  <Badge label={st.toUpperCase()} bg={tone.bg} fg={tone.fg} />
                </View>
              </View>
            );
          })
        )}
      </SectionCard>

      {rows.length > 0 && !locked ? (
        <PillButton
          label={saving ? "Submitting…" : `Submit ${rows.length} Attendance Records (Once Today)`}
          icon="save"
          block
          disabled={saving}
          onPress={() => void submit()}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  statRow: { flexDirection: "row", gap: 10 },
  dateChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1
  },
  lockBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1
  },
  studentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  statusPill: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  }
});
