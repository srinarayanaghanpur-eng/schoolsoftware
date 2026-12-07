# 06 — UI Component Inventory

This document catalogs every reusable UI primitive, composite widget, modal, shell, and feature-level component in `apps/mobile/design-system/` and `apps/mobile/features/`.

---

## 1. Core Design-System Primitives (`apps/mobile/design-system/components.tsx`)

| Component | Props | Visual & Behavioral Specification |
|---|---|---|
| `Icon` | `name: IconName`, `size = 21`, `tint?: string` | Renders `@expo/vector-icons` `MaterialIcons` glyph. Defaults to `t.ink`. |
| `DSText` | `variant?: keyof typeof type`, `tint?: string`, `...TextProps` | Maps weight to `PlusJakartaSans` family (`400`, `500`, `600`, `700`, `800`). Default color: `label`/`caption` → `t.mute`, `overline`/`navLabel` → `t.faint`, others → `t.ink`. Respects OS font scaling. |
| `Card` | `children`, `style` | Container with `t.card` bg, `1px` `t.line` border, `radius.xl` (`22px`), padding `14px 16px`, `elevation.card` shadow. |
| `SectionCard` | `heading: string`, `trailing?: ReactNode`, `children`, `style` | `Card` with `gap: 12px` and top header row: uppercase `overline` heading (`flex: 1`) + optional right-aligned `trailing` element (e.g., `Badge`, `"View all"`, date). |
| `PressableScale` | `onPress`, `children`, `style`, `accessibilityLabel`, `hitSlop`, `disabled` | Accessible button wrapper; dims to `opacity: 0.55` when disabled; scales to `0.96` with `opacity: 0.92` on press. |
| `PillButton` | `label`, `onPress`, `bg?`, `fg?`, `icon?`, `block?`, `disabled?` | Pill button (`radius.pill`, padding `10px 18px`, `t.blue` bg, `#FFFFFF` fg by default). Optional leading `17px` MaterialIcon, `13px` SemiBold single-line text. Stretches full width when `block=true`. |
| `Avatar` | `label: string`, `size = 44`, `bg?`, `fg?` | Circular container (`borderRadius: size/2`) with `t.blue` bg / `#FFFFFF` fg default and centered initials (`fontSize: size * 0.32`, SemiBold). |
| `TonalTile` | `bg: string`, `children`, `size = 38` | Rounded square (`size × size`, `radius.sm` `12px`) with soft tinted background for icons or subject codes. |
| `Badge` | `label: string`, `bg?`, `fg?` | Pill badge (`radius.pill`, padding `3px 9px`, `11.5px` Bold text). Default colors: `t.warnBg` / `t.warn`. |
| `UnreadDot` | `count: number` | Blue pill counter (`minWidth: 18`, `height: 18`, `10.5px` Bold white text). Hidden if `count <= 0`. |
| `ListRow` | `leading?`, `title`, `subtitle?`, `trailing?`, `onPress?`, `chevron?` | Horizontal row (`gap: 12px`, `paddingVertical: 2px`): leading slot, flex text column (`bodyMedium` title + `label` subtitle), trailing slot, optional `chevron-right` (`20px`, `t.faint`). Press highlights row with `t.tint`. |
| `ScreenHeader` | `eyebrow?: string`, `title: string`, `trailing?` | Top workspace greeting block: optional `eyebrow` (`12px` medium, `t.mute`), `display` title (`24px` Bold, `numberOfLines={1}`), optional `trailing` actions. |
| `PageTitle` | `children` | `display` (`24px` Bold) heading used on secondary tabs (`Tasks`, `Academics`, `Finance`, etc.). |
| `Hero` | `tone?: "primary" | "success" | "warning"`, `children`, `style` | Rounded (`22px`) horizontal banner (`padding: 16px 18px`, `gap: 14px`) with background `t.blue` (with `elevation.hero`), `t.okBg`, or `t.warnBg`. |
| `StatTile` | `value: string | number`, `label: string`, `tint?` | Equal-flex (`flex: 1`) `Card` (`radius.md` `16px`, padding `12px 8px`, centered) with `17px` Bold value and `11px` centered label (max 2 lines). |
| `FilterChips` | `options: string[]`, `value: string`, `onChange: (next) => void` | Wrapping horizontal pill row (`gap: 8px`). Selected chip has `t.tint` bg + `t.blue` text; unselected has `t.card` bg + `t.line` border + `t.ink` text. |
| `ProgressBar` | `percent: number`, `tint?` | `6px` tall pill track (`t.line`) with clamped `0–100%` fill (`t.blue` default). |
| `ProgressRow` | `label`, `percent`, `valueLabel?`, `tint?` | Label (`flex: 1`) + right-aligned percentage/ratio label above a `ProgressBar`. |
| `TextField` | `value`, `onChangeText`, `placeholder`, `icon?`, `trailing?`, `multiline?`, `secureTextEntry?`, `keyboardType?`, `...` | Rounded (`16px`) container (`t.bg` fill, `1px` `t.line` border, `t.blue` border + 3px web focus ring when focused, `paddingHorizontal: 14px`) wrapping borderless `15px` `TextInput` (`paddingVertical: 14px`). |
| `BottomSheet` | `visible`, `title`, `onClose`, `children`, `primaryLabel?`, `primaryDisabled?`, `onPrimary?` | Centered floating modal sheet over `rgba(15,21,53,0.55)` scrim (`maxWidth: 400`, `maxHeight: 86%`, `radius.xl`, `padding: 20px`). Title + close `X` icon, scrollable body, optional full-width `PillButton` footer. |
| `ConfirmDialog` | `visible`, `title`, `message`, `confirmLabel`, `busyLabel`, `cancelLabel`, `busy`, `destructive`, `icon`, `onCancel`, `onConfirm` | Centered dialog (`maxWidth: 360`, `radius.xl`, `padding: 20px`) with `52×52` tonal icon box (`t.badBg` or `t.tint`), centered title/message, and 2-button row (`Cancel` on `t.bg` + `Confirm` on `t.bad` or `t.blue`). |
| `ToastProvider` / `useToast` | `show(msg: string)` | Top-floating toast (`top: 16px`, `left/right: 16px`, `t.ink` bg, `t.card` text, `check-circle` icon) visible for `2600ms`. |
| `LoadingState` | `label = "Loading…"` | Centered muted text with `paddingVertical: 28px`. |
| `EmptyState` | `icon = "inbox"`, `label` | Centered `28px` `t.faint` icon + muted label (`paddingVertical: 28px`). |
| `ErrorState` | `message`, `onRetry?` | Centered `28px` `error-outline` (`t.bad`) + error text + optional `Retry` `PillButton`. |
| `Skeleton` / `SkeletonRows` / `SkeletonPage` | `width`, `height`, `radius` / `count = 3` | Pulsing `t.line` shimmer bars (opacity `0.35 ↔ 1.0`, `750ms`). `SkeletonRows` renders avatar circle + 2 text bars × `count`. `SkeletonPage` renders `FunLoader`. |

---

## 2. Chrome & Data Visualization Widgets (`design-system/`)

| Component | Source | Visual & Behavioral Specification |
|---|---|---|
| `AppHeader` | `design-system/shell.tsx` | Top bar (`t.card` bg, `1px` `t.line` bottom border, `padding: 14px 18px 12px` + safe area top): `40×40` `LOGO.png`, `"Sri Narayana High School"` (`15px` ExtraBold) + role `subtitle` (`11px`), optional `trailing`, and `48×48` (`radius: 14px`) Light/Dark theme toggle button (`light-mode` / `dark-mode`). |
| `AppShell` | `design-system/shell.tsx` | Full-screen wrapper: `AppHeader` + optional dark `offline` banner + flex body + bottom `78px` spacer + absolutely positioned frosted glass dock (`BlurView`, top radius `28px`, `rgba(255,255,255,0.62)` light / `rgba(22,18,44,0.55)` dark). Renders up to 5 tabs with active `t.tint` pill, `22px` icon, optional red `navBadge` (`9+`), and `11px` label. |
| `FunLoader` | `design-system/FunLoader.tsx` | Full-screen centered bouncing `116×116` `LOGO.png` (`64px` jump + squash/stretch + scaling floor shadow) + rotating witty caption every 2s. |
| `ProgressRing` | `design-system/widgets.tsx` | `150×150` SVG circular ring (`r=62`, `strokeWidth=10`, `t.line` track, `t.blue` rounded arc rotated `-90°`) with centered child slot. |
| `BarChart` | `design-system/widgets.tsx` | Vertical column chart (`height = 92px`) styled for dark/blue hero banners: bars in `rgba(255,255,255,0.35)` or `#FFFFFF` (`highlight: true`), rounded top (`6px`), single-letter weekday labels below (`10px`, `rgba(255,255,255,0.7)`). |
| `MonthCalendar` | `design-system/widgets.tsx` | Monday-first 7-column calendar grid (`M T W T F S S`). Cells (`width: 12%`, `aspectRatio: 1`, `radius: 10px`) tinted by mark: `P` (`t.okBg`/`t.ok`), `A` (`t.badBg`/`t.bad`), `L` (`t.warnBg`/`t.warn`), `today` gets `2px` `t.blue` border. Includes 3-dot legend (`Present`, `Absent`, `Leave`). |

---

## 3. Specialized Feature Components (`apps/mobile/features/` & `app/`)

| Component | Source | Used In | Description |
|---|---|---|---|
| `LoginField` | `app/login.tsx` | `/login` | Neumorphic `46px` tall pill-rounded (`16px`) input with soft blue shadow, `18px` leading icon, borderless input, optional trailing eye button, and `2px` `#2F5BEA` focus border. |
| `FormField` | `app/new-user.tsx` | `/new-user` | Labeled (`10px` uppercase tracking) rounded (`15px`) white input container (`minHeight: 48px`). |
| `ChildSwitcher` | `features/parent/ChildSwitcher.tsx` | All `/parent/*` screens | Horizontal wrapping pill tabs showing each linked child's first name when `children.length >= 2`. Active pill uses `t.tint` + bold label. |
| `SelfieCaptureModal` | `features/teacher/SelfieCaptureModal.tsx` | `/teacher/attendance` | Dark overlay modal with `Card`, `340px` front `CameraView` (or permission prompt), `Cancel` & `Take selfie` buttons. |
| `FaceCheckModal` | `features/driver/FaceCheckModal.tsx` | `/driver` | Dark overlay modal with `300px` front `CameraView`, oval guide, animated horizontal green scan line, simulated success overlay (`"Face matched"` / `"On-device preview check"`), and `"Demo verification only"` caption. |
| `LocationTutorialModal` | `features/driver/LocationTutorialModal.tsx` | `/driver`, `/driver/profile` | Scrollable modal displaying a miniature Android phone frame showing Settings → NarayanaOS → Location permissions with `"Allow all the time"` and `"Use precise location"` highlighted, plus `Open phone settings` button. |
| `SwipeToStart` | `features/driver/SwipeToStart.tsx` | `/driver` | `64px` tall Rapido-style swipe-to-confirm pill track (`PanResponder`). Circular `56×56` arrow knob slides right; triggers `onComplete` at `>= 72%` drag; supports `"primary"` (blue) and `"danger"` (red) tones and `disabled` state. |
| `PulseDot` | `app/driver/index.tsx` | `/driver` | `9px` green live indicator dot with expanding `18px` pulsing halo (`t.ok`). |
| `DisabledNotice` | `features/parent/shell.tsx`, `features/teacher/shell.tsx`, `features/driver/shell.tsx` | Role Shells | Centered `Card` with `block` (`t.bad`) icon, `"Feature Disabled"` / `"Driver Tracking Disabled"` title, and admin notice when portal/tab flag is disabled. |
| `StatCard` | `app/admin/profile.tsx` | Admin / Principal / Accountant Profile | Clickable or static KPI card (`TonalTile` + `display` value + `overline` label). |
| `ScreenBack` | `features/admin/featureScreens/shared.tsx` | Admin / Principal / Accountant subpages | Inline `arrow-back` + `"Back"` (`t.blue`) pressable row at top of detail/search screens. |
