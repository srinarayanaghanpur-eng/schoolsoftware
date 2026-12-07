import React, { useCallback, useEffect, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, Switch, View } from "react-native";
import { formatTime12Hour } from "@sri-narayana/shared";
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
  StatTile,
  TextField,
  TonalTile,
  useToast
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { useMobileSession } from "@/lib/mobileSession";
import {
  fetchAdminGpsControl,
  fetchAdminTransportSummary,
  updateAdminAutoBusTracking,
  wakeAdminBusGps,
  type AdminAutoBusTrackingConfig,
  type AdminBusGpsStatus,
  type AdminLiveBusLocation,
  type AdminTransportTripSummary
} from "../api";
import { localDateKey } from "@/features/teacher/hooks";

export function TransportFleetScreen() {
  const { t } = useTheme();
  const toast = useToast();
  const { profile } = useMobileSession();
  const isSuperAdmin = profile?.role === "super_admin";

  const [locations, setLocations] = useState<AdminLiveBusLocation[]>([]);
  const [trips, setTrips] = useState<AdminTransportTripSummary[]>([]);
  const [buses, setBuses] = useState<AdminBusGpsStatus[]>([]);
  const [autoCfg, setAutoCfg] = useState<AdminAutoBusTrackingConfig>({
    enabled: true,
    morningStart: "06:30",
    morningEnd: "09:30",
    dropStart: "15:30",
    dropEnd: "18:30",
    minSpeedKmh: 12,
    idleStopMinutes: 15
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wakingId, setWakingId] = useState<string | null>(null);
  const [savingCfg, setSavingCfg] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [mStart, setMStart] = useState("06:30");
  const [mEnd, setMEnd] = useState("09:30");
  const [dStart, setDStart] = useState("15:30");
  const [dEnd, setDEnd] = useState("18:30");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, controlRes] = await Promise.all([
        fetchAdminTransportSummary(localDateKey()),
        fetchAdminGpsControl().catch(() => null)
      ]);
      setLocations(summaryRes.locations);
      setTrips(summaryRes.trips);
      if (controlRes) {
        setBuses(controlRes.buses);
        setAutoCfg(controlRes.autoTracking);
        setMStart(controlRes.autoTracking.morningStart);
        setMEnd(controlRes.autoTracking.morningEnd);
        setDStart(controlRes.autoTracking.dropStart);
        setDEnd(controlRes.autoTracking.dropEnd);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load live bus fleet.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleAutoEnabled = async (nextEnabled: boolean) => {
    if (savingCfg || !isSuperAdmin) return;
    const prev = autoCfg;
    const next = { ...autoCfg, enabled: nextEnabled };
    setAutoCfg(next);
    setSavingCfg(true);
    try {
      await updateAdminAutoBusTracking(next);
      toast.show(nextEnabled ? "Auto Bus GPS enabled ✓" : "Auto Bus GPS paused");
    } catch (err) {
      setAutoCfg(prev);
      toast.show(err instanceof Error ? err.message : "Failed to save Auto-GPS toggle");
    } finally {
      setSavingCfg(false);
    }
  };

  const saveSchedule = async () => {
    if (savingCfg || !isSuperAdmin) return;
    setSavingCfg(true);
    try {
      const next: AdminAutoBusTrackingConfig = {
        ...autoCfg,
        morningStart: mStart.trim(),
        morningEnd: mEnd.trim(),
        dropStart: dStart.trim(),
        dropEnd: dEnd.trim()
      };
      const res = await updateAdminAutoBusTracking(next);
      setAutoCfg(res.autoTracking);
      setSchedOpen(false);
      toast.show("Schedule saved ✓");
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Enter times as HH:MM (e.g. 15:30)");
    } finally {
      setSavingCfg(false);
    }
  };

  const triggerWake = async (driverId?: string) => {
    if (wakingId || !isSuperAdmin) return;
    const key = driverId ?? "all";
    setWakingId(key);
    try {
      const res = await wakeAdminBusGps(driverId);
      toast.show(res.message || "Wake signal sent to bus phone ✓");
      void load();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to send GPS wake signal");
    } finally {
      setWakingId(null);
    }
  };

  if (loading && locations.length === 0 && trips.length === 0 && buses.length === 0 && !error) return <SkeletonPage />;
  if (error && locations.length === 0 && trips.length === 0 && buses.length === 0) return <ErrorState message={error} onRetry={load} />;

  const activeTrips = trips.filter((tr) => tr.status === "active").length;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
      >
        <PageTitle>Live Bus Fleet</PageTitle>
        <DSText variant="label">Real-time bus GPS, automatic schedule & driver alerts</DSText>

        <View style={styles.statRow}>
          <StatTile value={locations.filter((l) => l.online).length} label="Buses live" tint={t.ok} />
          <StatTile value={activeTrips} label="Active trips" tint={t.blue} />
          <StatTile value={buses.filter((b) => b.gpsState === "gps_off" || b.gpsState === "permission_denied").length} label="GPS off" tint={t.bad} />
        </View>

        {isSuperAdmin ? (
          <SectionCard
            heading="SUPER ADMIN · AUTO GPS CONTROL"
            trailing={
              <Switch
                value={autoCfg.enabled}
                disabled={savingCfg}
                onValueChange={(v) => void toggleAutoEnabled(v)}
                trackColor={{ false: t.line, true: t.blue }}
              />
            }
          >
            <DSText variant="body">
              {`Morning: ${formatTime12Hour(autoCfg.morningStart)} – ${formatTime12Hour(autoCfg.morningEnd)}`}
            </DSText>
            <DSText variant="body">
              {`Drop: ${formatTime12Hour(autoCfg.dropStart)} – ${formatTime12Hour(autoCfg.dropEnd)}`}
            </DSText>
            <DSText variant="caption" tint={t.mute}>
              Drivers auto-start on school days when moving & leaving campus (skips Sundays & holidays).
            </DSText>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              <View style={{ flex: 1 }}>
                <PillButton
                  label={wakingId === "all" ? "Waking…" : "Turn On All Bus GPS"}
                  icon="sensors"
                  block
                  disabled={Boolean(wakingId)}
                  onPress={() => void triggerWake()}
                />
              </View>
              <PillButton
                label="Edit Times"
                icon="schedule"
                bg={t.tint}
                fg={t.blue}
                onPress={() => setSchedOpen(true)}
              />
            </View>
          </SectionCard>
        ) : null}

        {buses.length > 0 ? (
          <SectionCard heading={`FLEET GPS STATUS (${buses.length})`}>
            {buses.map((bus) => {
              const tone =
                bus.gpsState === "live"
                  ? { bg: t.okBg, fg: t.ok, label: "LIVE" }
                  : bus.gpsState === "gps_off" || bus.gpsState === "permission_denied"
                    ? { bg: t.badBg, fg: t.bad, label: bus.gpsState === "gps_off" ? "GPS OFF" : "DENIED" }
                    : { bg: t.warnBg, fg: t.warn, label: "OFFLINE" };
              const lastLabel = bus.lastSeenMs
                ? new Date(bus.lastSeenMs).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true })
                : "No ping";
              return (
                <ListRow
                  key={bus.driverId}
                  leading={
                    <TonalTile bg={tone.bg}>
                      <Icon name="directions-bus" size={19} tint={tone.fg} />
                    </TonalTile>
                  }
                  title={`${bus.vehicleRegNo || "Bus"} · ${bus.driverName}`}
                  subtitle={`${bus.routeName || "Route"} · ${lastLabel}${bus.speedKmh != null ? ` · ${bus.speedKmh} km/h` : ""}`}
                  trailing={
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Badge label={tone.label} bg={tone.bg} fg={tone.fg} />
                      {isSuperAdmin && bus.gpsState !== "live" ? (
                        <PillButton
                          label={wakingId === bus.driverId ? "…" : "Wake"}
                          onPress={() => void triggerWake(bus.driverId)}
                        />
                      ) : null}
                    </View>
                  }
                />
              );
            })}
          </SectionCard>
        ) : null}

        <SectionCard heading={`LIVE GPS BUSES (${locations.length})`}>
          {locations.length === 0 ? (
            <EmptyState icon="directions-bus" label="No buses transmitting live GPS right now." />
          ) : (
            locations.map((loc) => (
              <ListRow
                key={loc.id}
                leading={
                  <TonalTile bg={loc.online ? t.okBg : t.warnBg}>
                    <Icon name="directions-bus" size={19} tint={loc.online ? t.ok : t.warn} />
                  </TonalTile>
                }
                title={loc.vehicleRegNo || loc.routeName || "School Bus"}
                subtitle={[loc.driverName, loc.routeName, `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`].filter(Boolean).join(" · ")}
                trailing={
                  <PillButton
                    label="Map"
                    icon="map"
                    onPress={() => {
                      const url = `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}`;
                      void Linking.openURL(url);
                    }}
                  />
                }
              />
            ))
          )}
        </SectionCard>

        <SectionCard heading={`TODAY’S TRIPS (${trips.length})`}>
          {trips.length === 0 ? (
            <Card>
              <EmptyState icon="route" label="No transport trips started today." />
            </Card>
          ) : (
            trips.map((trip) => (
              <ListRow
                key={trip.id}
                leading={
                  <TonalTile bg={trip.status === "active" ? t.okBg : t.tint}>
                    <Icon name="route" size={19} tint={trip.status === "active" ? t.ok : t.blue} />
                  </TonalTile>
                }
                title={`${trip.driverName || "Driver"} · ${String(trip.direction || "pickup").toUpperCase()}`}
                subtitle={`Boarded ${trip.totalBoarded ?? 0} · Alighted ${trip.totalAlighted ?? 0}`}
                trailing={
                  <Badge
                    label={String(trip.status || "active").toUpperCase()}
                    bg={trip.status === "active" ? t.okBg : t.tint}
                    fg={trip.status === "active" ? t.ok : t.blue}
                  />
                }
              />
            ))
          )}
        </SectionCard>
      </ScrollView>

      <BottomSheet
        visible={schedOpen}
        title="Auto-GPS Duty Windows"
        onClose={() => setSchedOpen(false)}
        primaryLabel={savingCfg ? "Saving…" : "Save Schedule"}
        primaryDisabled={savingCfg}
        onPrimary={() => void saveSchedule()}
      >
        <View style={{ gap: space.sm }}>
          <DSText variant="caption">{`Morning Pickup (currently ${formatTime12Hour(mStart)} – ${formatTime12Hour(mEnd)})`}</DSText>
          <TextField value={mStart} onChangeText={setMStart} placeholder="Morning Start (e.g. 06:30)" accessibilityLabel="Morning start" />
          <TextField value={mEnd} onChangeText={setMEnd} placeholder="Morning End (e.g. 09:30)" accessibilityLabel="Morning end" />
          <DSText variant="caption">{`Afternoon Drop (currently ${formatTime12Hour(dStart)} – ${formatTime12Hour(dEnd)})`}</DSText>
          <TextField value={dStart} onChangeText={setDStart} placeholder="Drop Start (e.g. 15:30 for 3:30 PM)" accessibilityLabel="Drop start" />
          <TextField value={dEnd} onChangeText={setDEnd} placeholder="Drop End (e.g. 18:30 for 6:30 PM)" accessibilityLabel="Drop end" />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 },
  statRow: { flexDirection: "row", gap: 10 }
});
