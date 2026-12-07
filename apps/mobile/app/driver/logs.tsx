import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import {
  Badge,
  BottomSheet,
  Card,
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
import { DriverShell } from "@/features/driver/shell";
import {
  getDriverLogs,
  submitDriverFuelLog,
  submitDriverKmLog,
  submitDriverLeave,
  type DriverLogsPayload
} from "@/lib/driverApi";
import { localDateKey } from "@/features/teacher/hooks";
import { formatSafeDate } from "@/lib/text";

const TABS = ["Fuel Logs", "Daily KM", "Leave", "Notices"] as const;
type DriverLogTab = (typeof TABS)[number];

export default function DriverLogsRoute() {
  return (
    <DriverShell>
      <DriverLogsScreen />
    </DriverShell>
  );
}

function DriverLogsScreen() {
  const { t } = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState<DriverLogTab>("Fuel Logs");
  const [data, setData] = useState<DriverLogsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fuel sheet
  const [fuelOpen, setFuelOpen] = useState(false);
  const [fuelDate, setFuelDate] = useState(localDateKey());
  const [liters, setLiters] = useState("");
  const [costPerLiter, setCostPerLiter] = useState("");
  const [odometer, setOdometer] = useState("");
  const [station, setStation] = useState("");
  const [fuelNotes, setFuelNotes] = useState("");

  // Daily KM sheet
  const [kmOpen, setKmOpen] = useState(false);
  const [kmDate, setKmDate] = useState(localDateKey());
  const [startOdo, setStartOdo] = useState("");
  const [endOdo, setEndOdo] = useState("");
  const [kmNotes, setKmNotes] = useState("");

  // Leave sheet
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [startDate, setStartDate] = useState(localDateKey());
  const [endDate, setEndDate] = useState(localDateKey());
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await getDriverLogs();
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load driver logs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleFuelSubmit = async () => {
    if (busy) return;
    const litersNum = Number(liters);
    const rateNum = Number(costPerLiter);
    const odoNum = odometer.trim() ? Number(odometer) : undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fuelDate.trim())) {
      toast.show("Enter date as YYYY-MM-DD");
      return;
    }
    if (!Number.isFinite(litersNum) || litersNum <= 0) {
      toast.show("Enter valid fuel quantity in liters");
      return;
    }
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      toast.show("Enter valid price per liter");
      return;
    }
    setBusy(true);
    try {
      const res = await submitDriverFuelLog({
        date: fuelDate.trim(),
        liters: litersNum,
        costPerLiter: rateNum,
        odometerReading: odoNum !== undefined && Number.isFinite(odoNum) ? odoNum : undefined,
        station: station.trim(),
        notes: fuelNotes.trim()
      });
      toast.show(`Fuel log saved (₹${res.totalCost.toLocaleString("en-IN")})`);
      setFuelOpen(false);
      setLiters("");
      setCostPerLiter("");
      setOdometer("");
      setStation("");
      setFuelNotes("");
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to save fuel log");
    } finally {
      setBusy(false);
    }
  };

  const handleKmSubmit = async () => {
    if (busy) return;
    const startNum = Number(startOdo);
    const endNum = Number(endOdo);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(kmDate.trim())) {
      toast.show("Enter date as YYYY-MM-DD");
      return;
    }
    if (!Number.isFinite(startNum) || startNum < 0 || !Number.isFinite(endNum) || endNum < startNum) {
      toast.show("End odometer must be at least start odometer");
      return;
    }
    setBusy(true);
    try {
      const res = await submitDriverKmLog({
        date: kmDate.trim(),
        startOdometer: startNum,
        endOdometer: endNum,
        notes: kmNotes.trim()
      });
      toast.show(`Saved ${res.kmRun} km`);
      setKmOpen(false);
      setStartOdo("");
      setEndOdo("");
      setKmNotes("");
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to save daily KM");
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveSubmit = async () => {
    if (busy) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate.trim())) {
      toast.show("Enter dates as YYYY-MM-DD");
      return;
    }
    if (endDate.trim() < startDate.trim()) {
      toast.show("End date must be on or after start date");
      return;
    }
    if (reason.trim().length < 3) {
      toast.show("Enter a brief leave reason");
      return;
    }
    setBusy(true);
    try {
      await submitDriverLeave({
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        reason: reason.trim()
      });
      toast.show("Leave request sent to school admin");
      setLeaveOpen(false);
      setReason("");
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to submit leave");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <SkeletonPage />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;

  const fuelLogs = data?.fuelLogs ?? [];
  const dailyKmLogs = data?.dailyKmLogs ?? [];
  const leaves = data?.leaves ?? [];
  const notices = data?.notices ?? [];
  const totalKmLogged = dailyKmLogs.reduce((sum, item) => sum + Number(item.kmRun ?? 0), 0);

  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
      >
        <PageTitle>Driver Logs</PageTitle>
        <DSText variant="label">
          {data?.vehicle.regNo ? `Bus ${data.vehicle.regNo}` : "Assigned vehicle"} · Fuel, KM & Leave
        </DSText>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <StatTile value={fuelLogs.length} label="Fuel entries" tint={t.blue} />
          <StatTile value={`${totalKmLogged} km`} label="Logged KM" tint={t.ok} />
          <StatTile value={leaves.filter((l) => l.status === "pending").length} label="Pending leave" tint={t.warn} />
        </View>

        <FilterChips
          options={[...TABS]}
          value={tab}
          onChange={(next) => setTab(next as DriverLogTab)}
        />

        {tab === "Fuel Logs" ? (
          <SectionCard
            heading="FUEL ENTRIES"
            trailing={<PillButton label="+ Fuel" icon="local-gas-station" onPress={() => setFuelOpen(true)} />}
          >
            {fuelLogs.length === 0 ? (
              <EmptyState icon="local-gas-station" label="No fuel entries recorded for your bus yet." />
            ) : (
              fuelLogs.map((log) => (
                <ListRow
                  key={log.id}
                  leading={
                    <TonalTile bg={t.warnBg}>
                      <Icon name="local-gas-station" size={19} tint={t.warn} />
                    </TonalTile>
                  }
                  title={`${log.liters} L · ₹${Number(log.totalCost ?? log.liters * log.costPerLiter).toLocaleString("en-IN")}`}
                  subtitle={`${log.date}${log.station ? ` · ${log.station}` : ""}${log.odometerReading ? ` · ${log.odometerReading} km` : ""}`}
                />
              ))
            )}
          </SectionCard>
        ) : null}

        {tab === "Daily KM" ? (
          <SectionCard
            heading="DAILY ODOMETER KM"
            trailing={<PillButton label="+ Log KM" icon="speed" onPress={() => setKmOpen(true)} />}
          >
            {dailyKmLogs.length === 0 ? (
              <EmptyState icon="speed" label="No daily odometer KM logs submitted yet." />
            ) : (
              dailyKmLogs.map((log) => (
                <ListRow
                  key={log.id}
                  leading={
                    <TonalTile bg={t.tint}>
                      <Icon name="speed" size={19} tint={t.blue} />
                    </TonalTile>
                  }
                  title={`${Number(log.kmRun ?? log.endOdometer - log.startOdometer)} km`}
                  subtitle={`${log.date} · ${log.startOdometer} → ${log.endOdometer} km`}
                />
              ))
            )}
          </SectionCard>
        ) : null}

        {tab === "Leave" ? (
          <SectionCard
            heading="MY LEAVE REQUESTS"
            trailing={<PillButton label="Apply" icon="event-busy" onPress={() => setLeaveOpen(true)} />}
          >
            {leaves.length === 0 ? (
              <EmptyState icon="event-available" label="No leave requests submitted yet." />
            ) : (
              leaves.map((item) => {
                const bg = item.status === "approved" ? t.okBg : item.status === "rejected" ? t.badBg : t.warnBg;
                const fg = item.status === "approved" ? t.ok : item.status === "rejected" ? t.bad : t.warn;
                return (
                  <ListRow
                    key={item.id}
                    leading={
                      <TonalTile bg={bg}>
                        <Icon name="event-note" size={19} tint={fg} />
                      </TonalTile>
                    }
                    title={`${item.startDate} → ${item.endDate}`}
                    subtitle={item.adminNote ? `${item.reason} · ${item.adminNote}` : item.reason}
                    trailing={<Badge label={item.status.toUpperCase()} bg={bg} fg={fg} />}
                  />
                );
              })
            )}
          </SectionCard>
        ) : null}

        {tab === "Notices" ? (
          <SectionCard heading="SCHOOL NOTICES">
            {notices.length === 0 ? (
              <EmptyState icon="campaign" label="No school notices for drivers right now." />
            ) : (
              notices.map((notice) => (
                <Card key={notice.id} style={{ gap: 4 }}>
                  <DSText variant="bodyMedium">{notice.title}</DSText>
                  <DSText variant="label">{notice.body}</DSText>
                  {notice.createdAt ? (
                    <DSText variant="caption" tint={t.faint}>
                      {formatSafeDate(notice.createdAt, { day: "numeric", month: "short", year: "numeric" })}
                    </DSText>
                  ) : null}
                </Card>
              ))
            )}
          </SectionCard>
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={fuelOpen}
        title="Add Fuel Log"
        onClose={() => setFuelOpen(false)}
        primaryLabel={busy ? "Saving…" : "Save Fuel Log"}
        primaryDisabled={busy}
        onPrimary={() => void handleFuelSubmit()}
      >
        <View style={{ gap: space.sm }}>
          <TextField value={fuelDate} onChangeText={setFuelDate} placeholder="Date (YYYY-MM-DD)" accessibilityLabel="Fuel date" />
          <TextField value={liters} onChangeText={setLiters} placeholder="Liters (e.g. 25)" keyboardType="numeric" accessibilityLabel="Liters" />
          <TextField value={costPerLiter} onChangeText={setCostPerLiter} placeholder="Cost per liter ₹ (e.g. 94.5)" keyboardType="numeric" accessibilityLabel="Cost per liter" />
          <TextField value={odometer} onChangeText={setOdometer} placeholder="Odometer KM (optional)" keyboardType="numeric" accessibilityLabel="Odometer reading" />
          <TextField value={station} onChangeText={setStation} placeholder="Fuel station (optional)" autoCapitalize="words" accessibilityLabel="Fuel station" />
          <TextField value={fuelNotes} onChangeText={setFuelNotes} placeholder="Notes (optional)" multiline accessibilityLabel="Fuel notes" />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={kmOpen}
        title="Log Daily KM"
        onClose={() => setKmOpen(false)}
        primaryLabel={busy ? "Saving…" : "Save Daily KM"}
        primaryDisabled={busy}
        onPrimary={() => void handleKmSubmit()}
      >
        <View style={{ gap: space.sm }}>
          <TextField value={kmDate} onChangeText={setKmDate} placeholder="Date (YYYY-MM-DD)" accessibilityLabel="KM date" />
          <TextField value={startOdo} onChangeText={setStartOdo} placeholder="Start odometer (e.g. 42150)" keyboardType="numeric" accessibilityLabel="Start odometer" />
          <TextField value={endOdo} onChangeText={setEndOdo} placeholder="End odometer (e.g. 42215)" keyboardType="numeric" accessibilityLabel="End odometer" />
          <TextField value={kmNotes} onChangeText={setKmNotes} placeholder="Notes (optional)" multiline accessibilityLabel="KM notes" />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={leaveOpen}
        title="Request Leave"
        onClose={() => setLeaveOpen(false)}
        primaryLabel={busy ? "Sending…" : "Submit Leave Request"}
        primaryDisabled={busy}
        onPrimary={() => void handleLeaveSubmit()}
      >
        <View style={{ gap: space.sm }}>
          <TextField value={startDate} onChangeText={setStartDate} placeholder="Start date (YYYY-MM-DD)" accessibilityLabel="Leave start date" />
          <TextField value={endDate} onChangeText={setEndDate} placeholder="End date (YYYY-MM-DD)" accessibilityLabel="Leave end date" />
          <TextField value={reason} onChangeText={setReason} placeholder="Reason for leave" autoCapitalize="sentences" multiline accessibilityLabel="Leave reason" />
        </View>
      </BottomSheet>
    </>
  );
}
