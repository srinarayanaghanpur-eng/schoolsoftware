import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  getApprovedPaidCLDays,
  getUnpaidAbsentDays,
  type SalaryReport
} from "@sri-narayana/shared";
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
  StatTile,
  TonalTile
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { TeacherShell } from "@/features/teacher/shell";
import { getTeacherSalaryReports } from "@/features/teacher/api";

function recentMonths(count = 4): string[] {
  const list: string[] = [];
  const d = new Date();
  for (let i = 0; i < count; i += 1) {
    const dt = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    list.push(`${yyyy}-${mm}`);
  }
  return list;
}

function formatInr(amount: number) {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export default function TeacherSalaryRoute() {
  return (
    <TeacherShell>
      <TeacherSalaryScreen />
    </TeacherShell>
  );
}

function TeacherSalaryScreen() {
  const { t } = useTheme();
  const months = useMemo(() => recentMonths(4), []);
  const [month, setMonth] = useState(months[0]);
  const [reports, setReports] = useState<SalaryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReports(await getTeacherSalaryReports(month));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load salary slip.");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && reports.length === 0 && !error) return <SkeletonPage />;

  const report = reports.find((r) => r.month === month) ?? reports[0] ?? null;

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
    >
      <PageTitle>Salary Slip</PageTitle>
      <DSText variant="label">Monthly payroll breakdown & paid leave credits</DSText>

      <FilterChips options={months} value={month} onChange={setMonth} />

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !report ? (
        <Card>
          <EmptyState icon="receipt-long" label={`No salary slip generated for ${month} yet.`} />
        </Card>
      ) : (
        <>
          <View style={styles.statRow}>
            <StatTile value={formatInr(report.netPayable ?? 0)} label="Net salary" tint={t.ok} />
            <StatTile value={formatInr(report.totalDeduction ?? 0)} label="Deductions" tint={t.bad} />
          </View>

          <SectionCard
            heading={`PAYSLIP · ${report.month}`}
            trailing={
              <Badge
                label={report.paid ? "PAID" : "PENDING"}
                bg={report.paid ? t.okBg : t.warnBg}
                fg={report.paid ? t.ok : t.warn}
              />
            }
          >
            <ListRow
              leading={<TonalTile bg={t.tint}><Icon name="payments" size={19} tint={t.blue} /></TonalTile>}
              title="Base monthly salary"
              trailing={<DSText variant="bodyMedium">{formatInr(report.baseSalary ?? 0)}</DSText>}
            />
            <ListRow
              leading={<TonalTile bg={t.okBg}><Icon name="event-available" size={19} tint={t.ok} /></TonalTile>}
              title="Present + Paid CL days"
              subtitle={`${report.presentDays ?? 0} present · ${getApprovedPaidCLDays(report)} CL`}
              trailing={<DSText variant="bodyMedium" tint={t.ok}>{`${report.earnedPaidDays ?? 0} / ${report.workingDays ?? 0}`}</DSText>}
            />
            <ListRow
              leading={<TonalTile bg={t.badBg}><Icon name="money-off" size={19} tint={t.bad} /></TonalTile>}
              title="Absent & late deductions"
              subtitle={`${getUnpaidAbsentDays(report)} unpaid absent · ${report.lateEntries ?? 0} late`}
              trailing={<DSText variant="bodyMedium" tint={t.bad}>-{formatInr(report.totalDeduction ?? 0)}</DSText>}
            />
            {(report.bonus ?? 0) > 0 ? (
              <ListRow
                leading={<TonalTile bg={t.okBg}><Icon name="stars" size={19} tint={t.ok} /></TonalTile>}
                title="Bonus / Allowance"
                trailing={<DSText variant="bodyMedium" tint={t.ok}>+{formatInr(report.bonus ?? 0)}</DSText>}
              />
            ) : null}
          </SectionCard>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  statRow: { flexDirection: "row", gap: 10 }
});
