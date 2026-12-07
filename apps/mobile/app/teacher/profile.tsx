/**
 * Teacher Profile — identity, attendance summary, menu, logout.
 */
import React, { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  Avatar, ConfirmDialog, DSText, Icon, ListRow, PillButton, ProgressRow, SectionCard, StatTile, TonalTile, useToast
} from "@/design-system/components";
import { radius, space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { useMobileSession } from "@/lib/mobileSession";
import { useTeacherAttendanceData } from "@/lib/useTeacherAttendanceData";
import { workspaceLabel } from "@/lib/roleRouting";
import { TeacherShell } from "@/features/teacher/shell";
import { initials, useAttendanceSummary } from "@/features/teacher/hooks";
import { displayLoginContact } from "@/lib/text";

export default function TeacherProfileRoute() {
  return (
    <TeacherShell>
      <TeacherProfile />
    </TeacherShell>
  );
}

function TeacherProfile() {
  const { t } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const session = useMobileSession();
  const { teacher, records, loading, refresh } = useTeacherAttendanceData();
  const summary = useAttendanceSummary(records);

  const name = teacher?.fullName ?? session.profile?.displayName ?? "Teacher";

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await session.logout();
      router.replace("/login" as never);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Logout failed. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => {
            refresh();
            void session.refresh();
          }}
          tintColor={t.blue}
        />
      }
    >
      <LinearGradient
        colors={[t.heroFrom, t.heroMid, t.heroTo]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.identityCard}
      >
        <Avatar label={initials(name)} size={64} bg="rgba(255,255,255,0.22)" fg="#FFFFFF" />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <DSText variant="title" tint="#FFFFFF" style={{ fontSize: 19 }} numberOfLines={1}>{name}</DSText>
          <DSText variant="label" tint="rgba(255,255,255,0.85)">
            {workspaceLabel(session.profile?.role)}
            {teacher?.subject ? ` · ${teacher.subject}` : ""}
          </DSText>
          <DSText variant="label" tint="rgba(255,255,255,0.85)">
            {teacher?.employeeId ?? displayLoginContact(session.profile)}
          </DSText>
        </View>
      </LinearGradient>

      <View style={styles.statRow}>
        <StatTile value={`${summary.percentage}%`} label="Attendance" tint={t.blue} />
        <StatTile value={summary.present} label="Present" tint={t.ok} />
        <StatTile value={summary.late} label="Late" tint={t.warn} />
      </View>

      <SectionCard heading="THIS MONTH">
        <ProgressRow
          label="Attendance rate"
          percent={summary.percentage}
          tint={summary.percentage >= 90 ? t.ok : t.warn}
        />
      </SectionCard>

      <SectionCard heading="MY DETAILS">
        <ListRow
          leading={<TonalTile bg={t.tint}><Icon name="badge" size={19} tint={t.blue} /></TonalTile>}
          title="Employee ID"
          subtitle={teacher?.employeeId ?? "Not set"}
        />
        <ListRow
          leading={<TonalTile bg={t.warnBg}><Icon name="phone" size={19} tint={t.warn} /></TonalTile>}
          title="Phone"
          subtitle={teacher?.phone ?? "Not set"}
        />
        <ListRow
          leading={<TonalTile bg={t.okBg}><Icon name="fingerprint" size={19} tint={t.ok} /></TonalTile>}
          title="Biometric ID"
          subtitle={teacher?.biometricUserId ?? "Not enrolled"}
        />
      </SectionCard>

      <SectionCard heading="MORE">
        <ListRow
          leading={<TonalTile bg={t.tint}><Icon name="history" size={19} tint={t.blue} /></TonalTile>}
          title="Attendance history"
          chevron
          onPress={() => router.push("/teacher/history" as never)}
        />
        <ListRow
          leading={<TonalTile bg={t.tint}><Icon name="task-alt" size={19} tint={t.blue} /></TonalTile>}
          title="My tasks"
          subtitle="Assigned by the principal"
          chevron
          onPress={() => router.push("/teacher/tasks" as never)}
        />
        <ListRow
          leading={<TonalTile bg={t.okBg}><Icon name="fact-check" size={19} tint={t.ok} /></TonalTile>}
          title="Student roll call"
          subtitle="Mark daily class attendance"
          chevron
          onPress={() => router.push("/teacher/student-attendance" as never)}
        />
        <ListRow
          leading={<TonalTile bg={t.warnBg}><Icon name="event-busy" size={19} tint={t.warn} /></TonalTile>}
          title="Leave requests"
          subtitle="Apply & track approval status"
          chevron
          onPress={() => router.push("/teacher/leaves" as never)}
        />
        <ListRow
          leading={<TonalTile bg={t.okBg}><Icon name="payments" size={19} tint={t.ok} /></TonalTile>}
          title="Salary slip"
          subtitle="Monthly payslip & attendance breakdown"
          chevron
          onPress={() => router.push("/teacher/salary" as never)}
        />
        <ListRow
          leading={<TonalTile bg={t.badBg}><Icon name="help-outline" size={19} tint={t.bad} /></TonalTile>}
          title="Help & support"
          chevron
          onPress={() => router.push("/support" as never)}
        />
      </SectionCard>

      <DSText variant="caption" style={{ textAlign: "center" }}>
        Your details are managed by the school office.
      </DSText>

      <View style={styles.logoutWrap}>
        <PillButton label="Logout from this device" bg={t.bad} icon="logout" onPress={() => setConfirmOpen(true)} />
      </View>

      <ConfirmDialog
        visible={confirmOpen}
        title="Log out?"
        message="You are getting logged out from this device."
        confirmLabel="Log out"
        busy={loggingOut}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => { setConfirmOpen(false); void logout(); }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  identityCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: radius.xl,
    padding: space.lg
  },
  statRow: { flexDirection: "row", gap: 10 },
  logoutWrap: { alignItems: "center" }
});
