import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  Badge,
  BottomSheet,
  DSText,
  EmptyState,
  ErrorState,
  Icon,
  ListRow,
  PageTitle,
  PillButton,
  SectionCard,
  SkeletonPage,
  StatTile,
  TextField,
  TonalTile,
  useToast
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { TeacherShell } from "@/features/teacher/shell";
import {
  getTeacherLeaves,
  submitTeacherLeave,
  type TeacherLeaveRequest
} from "@/features/teacher/api";
import { localDateKey } from "@/features/teacher/hooks";

export default function TeacherLeavesRoute() {
  return (
    <TeacherShell>
      <TeacherLeavesScreen />
    </TeacherShell>
  );
}

function TeacherLeavesScreen() {
  const { t } = useTheme();
  const toast = useToast();
  const [leaves, setLeaves] = useState<TeacherLeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [startDate, setStartDate] = useState(localDateKey());
  const [endDate, setEndDate] = useState(localDateKey());
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLeaves(await getTeacherLeaves());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load leave requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (busy) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate.trim())) {
      toast.show("Use YYYY-MM-DD format for dates");
      return;
    }
    if (endDate.trim() < startDate.trim()) {
      toast.show("End date must be on or after start date");
      return;
    }
    if (reason.trim().length < 3) {
      toast.show("Enter a reason (at least 3 characters)");
      return;
    }
    setBusy(true);
    try {
      await submitTeacherLeave({
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        reason: reason.trim()
      });
      toast.show("Leave request submitted ✓");
      setApplyOpen(false);
      setReason("");
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Unable to submit leave request.");
    } finally {
      setBusy(false);
    }
  };

  if (loading && leaves.length === 0) return <SkeletonPage />;
  if (error && leaves.length === 0) return <ErrorState message={error} onRetry={load} />;

  const pending = leaves.filter((l) => l.status === "pending").length;
  const approved = leaves.filter((l) => l.status === "approved").length;
  const rejected = leaves.filter((l) => l.status === "rejected").length;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <PageTitle>Leave</PageTitle>
            <DSText variant="label">Apply for casual or sick leave</DSText>
          </View>
          <PillButton label="Apply Leave" icon="add" onPress={() => setApplyOpen(true)} />
        </View>

        <View style={styles.statRow}>
          <StatTile value={pending} label="Pending" tint={t.warn} />
          <StatTile value={approved} label="Approved" tint={t.ok} />
          <StatTile value={rejected} label="Rejected" tint={t.bad} />
        </View>

        <SectionCard heading="LEAVE HISTORY">
          {leaves.length === 0 ? (
            <EmptyState icon="event-available" label="No leave applications yet. Tap Apply Leave to submit one." />
          ) : (
            leaves.map((item) => {
              const bg = item.status === "approved" ? t.okBg : item.status === "rejected" ? t.badBg : t.warnBg;
              const fg = item.status === "approved" ? t.ok : item.status === "rejected" ? t.bad : t.warn;
              return (
                <ListRow
                  key={item.id}
                  leading={
                    <TonalTile bg={bg}>
                      <Icon
                        name={item.status === "approved" ? "check-circle" : item.status === "rejected" ? "cancel" : "schedule"}
                        size={19}
                        tint={fg}
                      />
                    </TonalTile>
                  }
                  title={`${item.startDate} → ${item.endDate}`}
                  subtitle={item.adminNote ? `${item.reason} · Note: ${item.adminNote}` : item.reason}
                  trailing={<Badge label={item.status.toUpperCase()} bg={bg} fg={fg} />}
                />
              );
            })
          )}
        </SectionCard>
      </ScrollView>

      <BottomSheet
        visible={applyOpen}
        title="Apply for Leave"
        onClose={() => setApplyOpen(false)}
        primaryLabel={busy ? "Submitting…" : "Submit Leave Request"}
        primaryDisabled={busy}
        onPrimary={() => void submit()}
      >
        <View style={{ gap: space.sm }}>
          <DSText variant="caption">Dates (YYYY-MM-DD)</DSText>
          <TextField value={startDate} onChangeText={setStartDate} placeholder="Start date (YYYY-MM-DD)" accessibilityLabel="Start date" />
          <TextField value={endDate} onChangeText={setEndDate} placeholder="End date (YYYY-MM-DD)" accessibilityLabel="End date" />
          <DSText variant="caption">Reason</DSText>
          <TextField
            value={reason}
            onChangeText={setReason}
            placeholder="Reason for leave"
            autoCapitalize="sentences"
            multiline
            accessibilityLabel="Leave reason"
          />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  statRow: { flexDirection: "row", gap: 10 }
});
