import React, { useCallback, useEffect, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet } from "react-native";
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
  TonalTile
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { ParentShell } from "@/features/parent/shell";
import { ChildSwitcher } from "@/features/parent/ChildSwitcher";
import { useSelectChild, useSelectedChildId, useSelectedChildRaw } from "@/features/parent/SelectedChild";
import { useParentSummary } from "@/features/parent/hooks";
import {
  fetchPortalCampusData,
  type PortalDownloadItem,
  type PortalGalleryAlbum,
  type PortalPtmItem
} from "@/features/parent/api";

export default function ParentCampusRoute() {
  return (
    <ParentShell>
      <ParentCampusScreen />
    </ParentShell>
  );
}

function ParentCampusScreen() {
  const { t } = useTheme();
  const rawChoice = useSelectedChildRaw();
  const { linkedStudents } = useParentSummary(rawChoice);
  const activeId = useSelectedChildId(linkedStudents);
  const select = useSelectChild();

  const [tab, setTab] = useState<"PTM" | "Downloads" | "Gallery">("PTM");
  const [meetings, setMeetings] = useState<PortalPtmItem[]>([]);
  const [downloads, setDownloads] = useState<PortalDownloadItem[]>([]);
  const [albums, setAlbums] = useState<PortalGalleryAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPortalCampusData(activeId);
      setMeetings(res.meetings);
      setDownloads(res.downloads);
      setAlbums(res.albums);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load campus updates.");
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && meetings.length === 0 && downloads.length === 0 && albums.length === 0 && !error) {
    return <SkeletonPage />;
  }
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.blue} />}
    >
      <PageTitle>Campus & Docs</PageTitle>
      <DSText variant="label">PTM schedules, circulars, downloads & event gallery</DSText>

      <ChildSwitcher children={linkedStudents} selectedId={activeId} onSelect={select} />

      <FilterChips
        options={["PTM", "Downloads", "Gallery"]}
        value={tab}
        onChange={(v) => setTab(v as "PTM" | "Downloads" | "Gallery")}
      />

      {tab === "PTM" ? (
        <SectionCard heading={`PTM MEETINGS (${meetings.length})`}>
          {meetings.length === 0 ? (
            <EmptyState icon="groups" label="No Parent-Teacher Meetings scheduled right now." />
          ) : (
            meetings.map((m) => (
              <ListRow
                key={m.id}
                leading={<TonalTile bg={t.tint}><Icon name="groups" size={19} tint={t.blue} /></TonalTile>}
                title={m.title || "Parent-Teacher Meeting"}
                subtitle={[m.date, m.startTime ? `${m.startTime}${m.endTime ? `–${m.endTime}` : ""}` : "", m.venue].filter(Boolean).join(" · ")}
                trailing={m.className ? <Badge label={`Class ${m.className}`} bg={t.tint} fg={t.blue} /> : undefined}
              />
            ))
          )}
        </SectionCard>
      ) : null}

      {tab === "Downloads" ? (
        <SectionCard heading={`CIRCULARS & FILES (${downloads.length})`}>
          {downloads.length === 0 ? (
            <EmptyState icon="download" label="No downloadable circulars posted yet." />
          ) : (
            downloads.map((d) => (
              <ListRow
                key={d.id}
                leading={<TonalTile bg={t.okBg}><Icon name="description" size={19} tint={t.ok} /></TonalTile>}
                title={d.title}
                subtitle={d.description || d.category || "Document"}
                chevron={Boolean(d.fileUrl)}
                onPress={d.fileUrl ? () => void Linking.openURL(d.fileUrl!) : undefined}
              />
            ))
          )}
        </SectionCard>
      ) : null}

      {tab === "Gallery" ? (
        albums.length === 0 ? (
          <Card>
            <EmptyState icon="photo-library" label="No photo albums shared yet." />
          </Card>
        ) : (
          albums.map((album) => (
            <SectionCard
              key={album.id}
              heading={`${album.category || "ALBUM"} · ${album.eventDate || ""}`}
              trailing={<Badge label={`${album.photoUrls.length} photos`} bg={t.tint} fg={t.blue} />}
            >
              <DSText variant="bodyMedium">{album.title}</DSText>
              {album.photoUrls[0] ? (
                <ListRow
                  leading={<TonalTile bg={t.warnBg}><Icon name="photo" size={19} tint={t.warn} /></TonalTile>}
                  title="Open first photo in gallery"
                  chevron
                  onPress={() => void Linking.openURL(album.photoUrls[0])}
                />
              ) : null}
            </SectionCard>
          ))
        )
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: 14 }
});
