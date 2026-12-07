/**
 * Parent Messages tab.
 *
 * The design shows an inbox + chat thread. The backend currently exposes only
 * POST /api/portal/messages (parent → school); there is no inbox GET yet.
 * So this screen lists school notices as the read side, and implements the
 * compose flow (subject/body → POST) as a full-screen sheet matching the
 * design's thread overlay. Swap in a real inbox endpoint when it exists.
 */
import React, { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Avatar, Badge, BottomSheet, Card, DSText, EmptyState, ErrorState, Icon,
  PageTitle, PressableScale, SkeletonRows, TextField, useToast
} from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { sendParentMessage } from "@/features/parent/api";
import { useParentSummary } from "@/features/parent/hooks";
import { ChildSwitcher } from "@/features/parent/ChildSwitcher";
import { useSelectChild, useSelectedChildId, useSelectedChildRaw } from "@/features/parent/SelectedChild";
import { ParentShell } from "@/features/parent/shell";

export default function ParentMessagesRoute() {
  return (
    <ParentShell>
      <ParentMessagesScreen />
    </ParentShell>
  );
}

function ParentMessagesScreen() {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const rawChoice = useSelectedChildRaw();
  const { summary, linkedStudents, loading, error, refresh } = useParentSummary(rawChoice);
  const activeId = useSelectedChildId(linkedStudents);
  const select = useSelectChild();
  const [composeOpen, setComposeOpen] = useState(false);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const openCompose = () => {
    setComposeOpen(true);
  };

  const send = async () => {
    if (sending || !body.trim()) return;
    if (!summary?.student.id) {
      toast.show("Please select a student linked to your account.");
      return;
    }
    setSending(true);
    try {
      await sendParentMessage({
        studentId: summary?.student.id,
        type: "enquiry",
        subject: `Message from parent of ${summary?.student.name ?? "student"}`,
        body: body.trim()
      });
      setBody("");
      setComposeOpen(false);
      toast.show("Message sent to the school ✓");
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Unable to send message.");
    } finally {
      setSending(false);
    }
  };

  const notices = summary?.notices ?? [];

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={notices}
        keyExtractor={(notice, index) => `${notice.title}-${notice.createdAt ?? index}`}
        renderItem={({ item: notice }) => (
          <Card style={styles.noticeCard}>
            <View style={styles.noticeTop}>
              <Avatar label="SA" size={40} bg={t.tint} fg={t.blue} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <DSText variant="bodyMedium" numberOfLines={2}>{notice.title}</DSText>
                {notice.createdAt ? (
                  <View style={styles.pillRow}>
                    <Badge label={notice.createdAt.slice(0, 10)} bg={t.tint} fg={t.blue} />
                  </View>
                ) : null}
              </View>
            </View>
            <DSText variant="label" style={styles.noticeBody}>{notice.body}</DSText>
          </Card>
        )}
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={t.blue} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <PageTitle>Messages</PageTitle>
            <ChildSwitcher children={linkedStudents} selectedId={activeId} onSelect={select} />

            {loading && !summary ? <SkeletonRows count={3} /> : null}
            {error && !summary ? <ErrorState message={error} onRetry={refresh} /> : null}

            {summary && notices.length > 0 ? (
              <DSText variant="overline" style={styles.inboxLabel}>SCHOOL INBOX</DSText>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loading || !summary ? null : (
            <EmptyState icon="chat-bubble-outline" label="No school messages yet." />
          )
        }
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews={true}
      />

      {/* compose FAB */}
      <PressableScale accessibilityLabel="Message the school" onPress={openCompose} style={[styles.fab, { backgroundColor: t.blue, bottom: 20 + insets.bottom }]}>
        <Icon name="edit" size={22} tint="#FFFFFF" />
      </PressableScale>

      <BottomSheet
        visible={composeOpen}
        title="Message the school"
        onClose={() => { if (!sending) setComposeOpen(false); }}
        primaryLabel={sending ? "Sending…" : "Send message"}
        primaryDisabled={sending || !body.trim()}
        onPrimary={() => { void send(); }}
      >
        <DSText variant="label">
          {summary
            ? `About ${summary.student.name} · Class ${summary.student.className} — goes to the school office and class teacher.`
            : "Your message goes to the school office and your child\u2019s class teacher."}
        </DSText>
        <TextField
          value={body}
          onChangeText={setBody}
          placeholder="Type your message…"
          multiline
          accessibilityLabel="Message text"
          style={styles.composeBox}
        />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingBottom: 100, paddingTop: space.md, gap: 10 },
  header: { gap: 10 },
  inboxLabel: { marginTop: space.sm },
  noticeCard: { borderRadius: 18, gap: space.sm },
  noticeTop: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
  pillRow: { flexDirection: "row", marginTop: 6 },
  noticeBody: { lineHeight: 18 },
  fab: {
    position: "absolute",
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6
  },
  composeBox: { minHeight: 120 }
});
