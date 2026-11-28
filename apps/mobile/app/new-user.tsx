import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialIcons } from "@expo/vector-icons";
import { API_BASE_URL, API_REQUESTS_AVAILABLE, apiFetch, readJson, responseError } from "@/lib/api";
import { useTheme } from "@/lib/Theme";

const ROLE_OPTIONS = [
  { value: "teacher", label: "Teacher" },
  { value: "parent", label: "Parent" },
  { value: "accountant", label: "Accountant" },
  { value: "driver", label: "Driver" },
  { value: "principal", label: "Principal" }
] as const;

type FormState = {
  fullName: string;
  loginId: string;
  phone: string;
  email: string;
  role: string;
  subject: string;
  address: string;
  password: string;
  confirmPassword: string;
};

const EMPTY_FORM: FormState = {
  fullName: "",
  loginId: "",
  phone: "",
  email: "",
  role: "teacher",
  subject: "",
  address: "",
  password: "",
  confirmPassword: ""
};

function FormField({
  label,
  value,
  onChange,
  placeholder,
  secure,
  keyboardType,
  right
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  secure?: boolean;
  keyboardType?: "default" | "email-address" | "phone-pad";
  right?: React.ReactNode;
}) {
  const { t } = useTheme();
  return (
    <View style={styles.fieldBlock}>
      <Text style={[styles.label, { color: t.mute }]}>{label}</Text>
      <View style={[styles.field, { backgroundColor: t.card, borderColor: t.line }]}>
        <TextInput
          style={[styles.input, { color: t.ink }]}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={t.faint}
          secureTextEntry={secure}
          keyboardType={keyboardType}
          autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
          autoCorrect={false}
        />
        {right}
      </View>
    </View>
  );
}

export default function NewUserScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, dark } = useTheme();
  const accent = dark ? t.blue2 : t.blue;
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ requestId?: string; message: string } | null>(null);

  const update = (key: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async () => {
    if (loading) return;
    setError(null);
    if (!form.fullName.trim() || !form.loginId.trim() || !form.phone.trim()) {
      setError("Please enter your full name, Login ID and phone number.");
      return;
    }
    if (form.role === "teacher" && !form.subject.trim()) {
      setError("Please enter the subject you teach.");
      return;
    }
    if (form.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("Password and confirm password must match.");
      return;
    }
    if (!API_REQUESTS_AVAILABLE || !API_BASE_URL) {
      setError("The server is not configured. Please contact the school office.");
      return;
    }

    setLoading(true);
    try {
      const response = await apiFetch(`${API_BASE_URL}/api/user-requests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...form,
          loginId: form.loginId.trim().toUpperCase()
        })
      });
      if (!response.ok) {
        throw await responseError(response, "Unable to send the request.");
      }
      const result = await readJson<{ ok?: boolean; message?: string; requestId?: string; error?: string }>(response);
      if (result.ok === false) {
        throw new Error(result.error ?? "Unable to send the request.");
      }
      setSuccess({
        requestId: result.requestId,
        message: result.message ?? "Request sent to admin. Your account can be used after approval."
      });
      setForm(EMPTY_FORM);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to send the request.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ flex: 1, backgroundColor: t.bg }}
    >
      <ScrollView
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backRow}
        >
          <MaterialIcons name="arrow-back" size={20} color={accent} />
          <Text style={[styles.backText, { color: accent }]}>Back to login</Text>
        </Pressable>

        {success ? (
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={[styles.successIcon, { backgroundColor: t.okBg }]}>
              <MaterialIcons name="check-circle" size={42} color={t.ok} />
            </View>
            <Text style={[styles.title, { color: t.ink }]}>Waiting for admin approval</Text>
            <Text style={[styles.subtitle, { color: t.mute }]}>{success.message}</Text>
            <View style={[styles.noteBox, { backgroundColor: t.tint }]}>
              <Text style={[styles.noteText, { color: t.ink }]}>
                {success.requestId ? `Request ID: ${success.requestId}. ` : ""}
                You can login with the same Login ID after the admin approves your account.
              </Text>
            </View>
            <Pressable
              onPress={() => router.replace("/login" as never)}
              style={[styles.primaryButton, { backgroundColor: accent }]}
            >
              <Text style={styles.primaryText}>Back to login</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={[styles.heroIcon, { backgroundColor: t.tint }]}>
              <MaterialIcons name="person-add" size={34} color={accent} />
            </View>
            <Text style={[styles.eyebrow, { color: accent }]}>NEW USER</Text>
            <Text style={[styles.title, { color: t.ink }]}>Request an account</Text>
            <Text style={[styles.subtitle, { color: t.mute }]}>
              Enter your details. Admin will verify the request and create your login.
            </Text>

            <View style={styles.form}>
              <FormField label="FULL NAME *" value={form.fullName} onChange={(value) => update("fullName", value)} placeholder="Enter full name" />
              <FormField
                label="LOGIN ID *"
                value={form.loginId}
                onChange={(value) => update("loginId", value.toUpperCase())}
                placeholder="Example: TCH1042"
              />
              <FormField label="PHONE NUMBER *" value={form.phone} onChange={(value) => update("phone", value)} placeholder="10-digit mobile number" keyboardType="phone-pad" />
              <FormField label="EMAIL (OPTIONAL)" value={form.email} onChange={(value) => update("email", value)} placeholder="name@email.com" keyboardType="email-address" />

              <View style={styles.fieldBlock}>
                <Text style={[styles.label, { color: t.mute }]}>ROLE *</Text>
                <View style={styles.roleRow}>
                  {ROLE_OPTIONS.map((option) => {
                    const selected = form.role === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        onPress={() => update("role", option.value)}
                        style={[
                          styles.roleChip,
                          {
                            backgroundColor: selected ? accent : t.card,
                            borderColor: selected ? accent : t.line
                          }
                        ]}
                      >
                        <Text style={[styles.roleText, { color: selected ? "#FFFFFF" : t.mute }]}>{option.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <FormField
                label={form.role === "teacher" ? "SUBJECT *" : "SUBJECT (OPTIONAL)"}
                value={form.subject}
                onChange={(value) => update("subject", value)}
                placeholder="Example: Mathematics"
              />
              <FormField label="ADDRESS (OPTIONAL)" value={form.address} onChange={(value) => update("address", value)} placeholder="Village / town" />

              <FormField
                label="PASSWORD *"
                value={form.password}
                onChange={(value) => update("password", value)}
                placeholder="At least 8 characters"
                secure={!showPassword}
                right={
                  <Pressable onPress={() => setShowPassword((value) => !value)} hitSlop={10}>
                    <MaterialIcons name={showPassword ? "visibility-off" : "visibility"} size={20} color={t.mute} />
                  </Pressable>
                }
              />
              <FormField
                label="CONFIRM PASSWORD *"
                value={form.confirmPassword}
                onChange={(value) => update("confirmPassword", value)}
                placeholder="Re-enter password"
                secure={!showPassword}
              />

              {error ? (
                <View style={[styles.errorBox, { backgroundColor: t.badBg, borderColor: t.bad }]}>
                  <MaterialIcons name="error-outline" size={18} color={t.bad} />
                  <Text style={[styles.errorText, { color: t.bad }]}>{error}</Text>
                </View>
              ) : null}

              <Pressable
                disabled={loading}
                onPress={submit}
                style={[styles.primaryButton, { backgroundColor: accent, opacity: loading ? 0.7 : 1 }]}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <MaterialIcons name="person-add" size={20} color="#FFFFFF" />
                )}
                <Text style={styles.primaryText}>{loading ? "Sending request..." : "Send request to admin"}</Text>
              </Pressable>

              <Text style={[styles.helper, { color: t.mute }]}>
                The account stays disabled until an admin approves it. You will use this same Login ID and password after approval.
              </Text>
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, gap: 14, flexGrow: 1 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  backText: { fontSize: 14, fontWeight: "700" },
  card: { borderRadius: 24, borderWidth: 1, padding: 20, gap: 10 },
  heroIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", alignSelf: "center" },
  successIcon: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", alignSelf: "center" },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 2, textAlign: "center" },
  title: { fontSize: 24, fontWeight: "800", textAlign: "center" },
  subtitle: { fontSize: 14, fontWeight: "500", lineHeight: 21, textAlign: "center" },
  form: { gap: 12, marginTop: 6 },
  fieldBlock: { gap: 6 },
  label: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  field: {
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  input: { flex: 1, minWidth: 0, paddingVertical: 10, fontSize: 15, fontWeight: "600" },
  roleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  roleChip: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9 },
  roleText: { fontSize: 12, fontWeight: "700" },
  errorBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderWidth: 1, borderRadius: 14, padding: 10 },
  errorText: { flex: 1, fontSize: 12, fontWeight: "700", lineHeight: 17 },
  primaryButton: { minHeight: 50, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  noteBox: { borderRadius: 16, padding: 14, marginTop: 4 },
  noteText: { fontSize: 13, fontWeight: "600", lineHeight: 20, textAlign: "center" },
  helper: { fontSize: 11, fontWeight: "500", lineHeight: 16, textAlign: "center" }
});
