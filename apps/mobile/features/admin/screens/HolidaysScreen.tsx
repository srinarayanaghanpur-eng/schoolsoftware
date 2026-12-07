import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  Badge,
  BottomSheet,
  ConfirmDialog,
  DSText,
  EmptyState,
  ErrorState,
  FilterChips,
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
import { useMobileSession } from "@/lib/mobileSession";
import {
  cancelDeclaredHoliday,
  createSingleHoliday,
  declareHolidayRange,
  deleteAdminHoliday,
  fetchAdminHolidays,
  type AdminHolidayItem
} from "../api";
import { localDateKey } from "@/features/teacher/hooks";

const HOLIDAY_TYPES = ["school", "public", "exam", "other"] as const;

export function HolidaysScreen() {
  const { t } = useTheme();
  const toast = useToast();
  const { profile } = useMobileSession();
  const role = profile?.role ?? "";
  const isSuperAdmin = role === "super_admin";
  const canEdit = role === "super_admin" || role === "admin" || role === "settings_manager";

  const [holidays, setHolidays] = useState<AdminHolidayItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [mode, setMode] = useState<"Single" | "Declare Range">("Single");
  const [title, setTitle] = useState("");
  const [fromDate, setFromDate] = useState(localDateKey());
  const [toDate, setToDate] = useState(localDateKey());
  const [type, setType] = useState<"school" | "public" | "exam" | "other">("school");
  const [saving, setSaving] = useState(false);
  const [confirmItem, setConfirmItem] = useState<AdminHolidayItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setHolidays(await fetchAdminHolidays());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load holidays.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (saving) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate.trim())) {
      toast.show("Enter date as YYYY-MM-DD");
      return;
    }
    if (!title.trim()) {
      toast.show(mode === "Declare Range" ? "Enter reason for holiday" : "Enter holiday title");
      return;
    }
    setSaving(true);
    try {
      if (mode === "Declare Range" && isSuperAdmin) {
        await declareHolidayRange({
          fromDate: fromDate.trim(),
          toDate: (toDate.trim() || fromDate.trim()),
          reason: title.trim()
        });
        toast.show("Holiday declared & staff/parents alerted ✓");
      } else {
        await createSingleHoliday({
          title: title.trim(),
          date: fromDate.trim(),
          type
        });
        toast.show("Holiday saved & staff/parents alerted ✓");
      }
      setAddOpen(false);
      setTitle("");
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Unable to save holiday.");
    } finally {
      setSaving(false);
    }
  };

  const confirmAction = async () => {
    if (!confirmItem) return;
    const item = confirmItem;
    setConfirmItem(null);
    try {
      if (item.type === "management_declared") {
        await cancelDeclaredHoliday(item.id);
        toast.show("Declared holiday cancelled");
      } else {
        await deleteAdminHoliday(item.id);
        toast.show("Holiday removed");
      }
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Unable to remove holiday.");
    }
  };

  if (loading && holidays.length === 0 && !error) return <SkeletonPage />;
  if (error && holidays.length === 0) return <ErrorState message={error} onRetry={load} />;

  const today = localDateKey();
  const active = holidays.filter((h) => h.isActive !== false);
  const upcomingCount = active.filter((h) => h.date >= today).length;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <PageTitle>Holidays</PageTitle>
            <DSText variant="label">School breaks & management-declared holidays</DSText>
          </View>
          {canEdit ? (
            <PillButton label="Add" icon="add" onPress={() => setAddOpen(true)} />
          ) : null}
        </View>

        <View style={styles.statRow}>
          <StatTile value={upcomingCount} label="Upcoming" tint={t.blue} />
          <StatTile value={active.length} label="Active total" tint={t.ok} />
        </View>

        <SectionCard heading={`CALENDAR (${holidays.length})`}>
          {holidays.length === 0 ? (
            <EmptyState icon="event" label="No holidays recorded yet." />
          ) : (
            holidays.map((item) => {
              const cancelled = item.isActive === false;
              const isMgmt = item.type === "management_declared";
              const canRemove =
                !cancelled && ((isMgmt && isSuperAdmin) || (!isMgmt && canEdit));
              return (
                <ListRow
                  key={item.id}
                  leading={
                    <TonalTile bg={cancelled ? t.badBg : isMgmt ? t.warnBg : t.tint}>
                      <Icon
                        name={isMgmt ? "campaign" : "event"}
                        size={19}
                        tint={cancelled ? t.bad : isMgmt ? t.warn : t.blue}
                      />
                    </TonalTile>
                  }
                  title={item.reason || item.title}
                  subtitle={`${item.date} · ${item.type.replace(/_/g, " ")}${item.declaredByName ? ` · ${item.declaredByName}` : ""}`}
                  trailing={
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {cancelled ? <Badge label="CANCELLED" bg={t.badBg} fg={t.bad} /> : null}
                      {canRemove ? (
                        <PillButton
                          label={isMgmt ? "Cancel" : "Delete"}
                          bg={t.badBg}
                          fg={t.bad}
                          onPress={() => setConfirmItem(item)}
                        />
                      ) : null}
                    </View>
                  }
                />
              );
            })
          )}
        </SectionCard>
      </ScrollView>

      <BottomSheet
        visible={addOpen}
        title="Schedule Holiday"
        onClose={() => setAddOpen(false)}
        primaryLabel={saving ? "Saving…" : "Save & Alert All"}
        primaryDisabled={saving}
        onPrimary={() => void submit()}
      >
        <View style={{ gap: space.sm }}>
          {isSuperAdmin ? (
            <FilterChips
              options={["Single", "Declare Range"]}
              value={mode}
              onChange={(v) => setMode(v as "Single" | "Declare Range")}
            />
          ) : null}
          <TextField
            value={title}
            onChangeText={setTitle}
            placeholder={mode === "Declare Range" ? "Reason (e.g. Heavy rain closure)" : "Holiday title"}
            autoCapitalize="sentences"
            accessibilityLabel="Holiday title"
          />
          <TextField
            value={fromDate}
            onChangeText={setFromDate}
            placeholder="Date YYYY-MM-DD"
            accessibilityLabel="From date"
          />
          {mode === "Declare Range" && isSuperAdmin ? (
            <TextField
              value={toDate}
              onChangeText={setToDate}
              placeholder="To date YYYY-MM-DD (optional)"
              accessibilityLabel="To date"
            />
          ) : (
            <FilterChips
              options={[...HOLIDAY_TYPES]}
              value={type}
              onChange={(v) => setType(v as "school" | "public" | "exam" | "other")}
            />
          )}
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={Boolean(confirmItem)}
        title={confirmItem?.type === "management_declared" ? "Cancel declared holiday?" : "Delete holiday?"}
        message={confirmItem ? `${confirmItem.reason || confirmItem.title} (${confirmItem.date}) — staff and parents will be alerted.` : ""}
        confirmLabel="Confirm"
        onCancel={() => setConfirmItem(null)}
        onConfirm={() => void confirmAction()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  statRow: { flexDirection: "row", gap: 10 }
});
