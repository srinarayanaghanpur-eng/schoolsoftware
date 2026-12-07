import React, { useCallback, useEffect, useState } from "react";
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
  TextField,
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
  type StudentAttendanceStatusValue
} from "@/features/teacher/api";
import { localDateKey } from "@/features/teacher/hooks";

const CLASSES = ["Nur", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
const STATUS_CYCLE: StudentAttendanceStatusValue[] = ["present", "absent", "late", "excused"];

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
  const [date, setDate] = useState(localDateKey());
  const [sectionsMap, setSectionsMap] = useState<Record<string, string[]>>({});
  const [className, setClassName] = useState("1");
  const [section, setSection] = useState("A");
  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [dirty, setDirty] = useState<Record<string, StudentAttendanceStatusValue>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getTeacherAssignments().catch(() => ({ teacherName: "", assignments: [] })),
      getClassSectionsMap().catch(() => ({} as Record<string, string[]>))
    ]).then(([assignRes, secRes]) => {
      if (!active) return;
      setSectionsMap(secRes);
      const primary =
        assignRes.assignments.find((a) => a.kind === "class_teacher") ?? assignRes.assignments[0];
      if (primary?.className) {
        setClassName(primary.className);
        if (primary.section) setSection(primary.section);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const availableSections = sectionsMap[className] ?? ["A", "B", "C"];
  useEffect(() => {
    if (!availableSections.includes(section)) {
      setSection(availableSections[0] ?? "A");
    }
  }, [availableSections, section]);

  const loadRoster = useCallback(async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getStudentAttendanceRoster({
        date: date.trim(),
        className,
        section
      });
      setRows(res.students);
      setDirty({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load student roster.");
    } finally {
      setLoading(false);
    }
  }, [date, className, section]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const effectiveStatus = (row: StudentAttendanceRow): StudentAttendanceStatusValue =>
    dirty[row.studentId] ?? (row.status || "present");

  const setStudentStatus = (studentId: string, nextStatus: StudentAttendanceStatusValue) => {
    setDirty((prev) => ({ ...prev, [studentId]: nextStatus }));
  };

  const markAllPresent = () => {
    const next: Record<string, StudentAttendanceStatusValue> = {};
    for (const row of rows) {
      next[row.studentId] = "present";
    }
    setDirty(next);
  };

  const submit = async () => {
    if (saving || rows.length === 0) return;
    setSaving(true);
    try {
      const records = rows.map((row) => ({
        studentId: row.studentId,
        status: effectiveStatus(row),
        remark: row.remark || ""
      }));
      const res = await saveStudentAttendanceRoster({
        date: date.trim(),
        className,
        section,
        records
      });
      toast.show(`Attendance saved for ${res.written} students ✓`);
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
      acc[st] += 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0, excused: 0 }
  );

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadRoster} tintColor={t.blue} />}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <PageTitle>Roll Call</PageTitle>
          <DSText variant="label">Daily student attendance · Parents notified on absent</DSText>
        </View>
        <PillButton
          label={saving ? "Saving…" : "Save"}
          icon="check"
          disabled={saving || rows.length === 0}
          onPress={() => void submit()}
        />
      </View>

      <Card style={{ gap: space.sm }}>
        <DSText variant="overline">CLASS, SECTION & DATE</DSText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <FilterChips options={CLASSES} value={className} onChange={setClassName} />
        </ScrollView>
        <FilterChips options={availableSections} value={section} onChange={setSection} />
        <TextField value={date} onChangeText={setDate} placeholder="Date (YYYY-MM-DD)" accessibilityLabel="Attendance date" />
      </Card>

      <View style={styles.statRow}>
        <StatTile value={counts.present} label="Present" tint={t.ok} />
        <StatTile value={counts.absent} label="Absent" tint={t.bad} />
        <StatTile value={counts.late} label="Late" tint={t.warn} />
      </View>

      <SectionCard
        heading={`CLASS ${className}-${section} (${rows.length})`}
        trailing={<PillButton label="All Present" icon="done-all" bg={t.okBg} fg={t.ok} onPress={markAllPresent} />}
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
                    {row.status ? "" : " · New"}
                  </DSText>
                </View>
                <View style={styles.statusRow}>
                  {STATUS_CYCLE.map((opt) => {
                    const selected = st === opt;
                    return (
                      <Pressable
                        key={opt}
                        onPress={() => setStudentStatus(row.studentId, opt)}
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: selected ? tone.bg : t.bg,
                            borderColor: selected ? tone.fg : t.line
                          }
                        ]}
                      >
                        <DSText variant="caption" tint={selected ? tone.fg : t.mute} style={{ fontWeight: "700" }}>
                          {opt[0].toUpperCase()}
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

      {rows.length > 0 ? (
        <PillButton
          label={saving ? "Saving…" : `Submit ${rows.length} Attendance Records`}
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
