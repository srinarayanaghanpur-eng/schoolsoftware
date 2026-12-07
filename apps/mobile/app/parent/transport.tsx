import React, { useCallback, useEffect, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  Badge,
  Card,
  DSText,
  EmptyState,
  ErrorState,
  Hero,
  Icon,
  ListRow,
  PageTitle,
  PillButton,
  SectionCard,
  SkeletonPage,
  TonalTile
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { ParentShell } from "@/features/parent/shell";
import { ChildSwitcher } from "@/features/parent/ChildSwitcher";
import { useSelectChild, useSelectedChildId, useSelectedChildRaw } from "@/features/parent/SelectedChild";
import { useParentSummary } from "@/features/parent/hooks";
import { fetchPortalTransport, type PortalTransportResponse } from "@/features/parent/api";

export default function ParentTransportRoute() {
  return (
    <ParentShell>
      <ParentTransportScreen />
    </ParentShell>
  );
}

function ParentTransportScreen() {
  const { t } = useTheme();
  const rawChoice = useSelectedChildRaw();
  const { linkedStudents } = useParentSummary(rawChoice);
  const activeId = useSelectedChildId(linkedStudents);
  const select = useSelectChild();

  const [data, setData] = useState<PortalTransportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchPortalTransport(activeId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load transport info.");
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonPage />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;

  const transport = data?.transport ?? null;
  const loc = transport?.liveLocation ?? null;

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
    >
      <PageTitle>School Bus</PageTitle>
      <DSText variant="label">Assigned route, stop timings & live GPS tracking</DSText>

      <ChildSwitcher children={linkedStudents} selectedId={activeId} onSelect={select} />

      {!transport ? (
        <Card>
          <EmptyState icon="directions-bus" label={data?.message || "No school bus transport assigned for this child."} />
        </Card>
      ) : (
        <>
          <Hero tone={transport.activeTrip ? (loc?.online ? "success" : "warning") : "primary"}>
            <TonalTile bg={t.card} size={42}>
              <Icon
                name="directions-bus"
                size={22}
                tint={transport.activeTrip ? (loc?.online ? t.ok : t.warn) : t.blue}
              />
            </TonalTile>
            <View style={{ flex: 1 }}>
              <DSText variant="bodyMedium" tint={transport.activeTrip ? t.ink : "#FFFFFF"}>
                {transport.activeTrip
                  ? loc?.online
                    ? `Bus Live · ${String(transport.activeTrip.direction).toUpperCase()}`
                    : "Trip Active (Waiting for GPS)"
                  : "No Active Bus Trip"}
              </DSText>
              <DSText variant="label" tint={transport.activeTrip ? t.mute : "rgba(255,255,255,0.85)"}>
                {transport.route?.name || "Assigned route"}
              </DSText>
            </View>
            {loc?.online ? <Badge label="LIVE" bg={t.card} fg={t.ok} /> : null}
          </Hero>

          {loc ? (
            <SectionCard heading="LIVE LOCATION">
              <ListRow
                leading={<TonalTile bg={loc.online ? t.okBg : t.warnBg}><Icon name="my-location" size={19} tint={loc.online ? t.ok : t.warn} /></TonalTile>}
                title={`${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`}
                subtitle={
                  loc.lastSeenMs
                    ? `Last seen ${Math.max(0, Math.floor((Date.now() - loc.lastSeenMs) / 1000))}s ago`
                    : "Latest bus fix"
                }
              />
              <PillButton
                label="Open Bus Location on Maps"
                icon="map"
                block
                onPress={() => {
                  const url = `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}`;
                  void Linking.openURL(url);
                }}
              />
            </SectionCard>
          ) : null}

          <SectionCard heading="STOP & VEHICLE DETAILS">
            {transport.stop ? (
              <ListRow
                leading={<TonalTile bg={t.tint}><Icon name="place" size={19} tint={t.blue} /></TonalTile>}
                title={`Stop: ${transport.stop.name}`}
                subtitle={[
                  transport.stop.pickupTime ? `Pickup ${transport.stop.pickupTime}` : "",
                  transport.stop.dropTime ? `Drop ${transport.stop.dropTime}` : ""
                ].filter(Boolean).join(" · ") || transport.stop.time || "Assigned bus stop"}
              />
            ) : null}
            {transport.vehicle ? (
              <ListRow
                leading={<TonalTile bg={t.okBg}><Icon name="directions-bus" size={19} tint={t.ok} /></TonalTile>}
                title={`Bus ${transport.vehicle.number || "Vehicle"}`}
                subtitle={`${transport.vehicle.model || transport.vehicle.type || "School Bus"}${transport.vehicle.capacity ? ` · ${transport.vehicle.capacity} seats` : ""}`}
              />
            ) : null}
            {transport.route?.driverName ? (
              <ListRow
                leading={<TonalTile bg={t.warnBg}><Icon name="person" size={19} tint={t.warn} /></TonalTile>}
                title={`Driver: ${transport.route.driverName}`}
                subtitle={transport.route.driverPhone || "School transport desk"}
                trailing={
                  transport.route.driverPhone ? (
                    <PillButton
                      label="Call"
                      icon="phone"
                      onPress={() => void Linking.openURL(`tel:${transport.route?.driverPhone}`)}
                    />
                  ) : undefined
                }
              />
            ) : null}
          </SectionCard>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 }
});
