"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  UserPlus
} from "lucide-react";

const SCHOOL_NAME = "SRI NARAYANA HIGH SCHOOL";
const PRODUCT_NAME = "NarayanaOS";
const SCHOOL_DISPLAY_NAME = "Sri Narayana High School";
const FOOTER_LINE = "© 2026 Sri Narayana High School · Powered by NarayanaOS";
const SCHOOL_LOGO_SRC = "/sri-narayana-high-school-logo.jpg";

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

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  required = true,
  autoComplete,
  right
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
  required?: boolean;
  autoComplete?: string;
  right?: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-extrabold uppercase tracking-[0.12em] text-slate-500">
        {label}{required ? " *" : ""}
      </span>
      <div className="flex h-12 items-center rounded-xl border border-stone-300 bg-white px-3 shadow-[0_8px_18px_rgba(15,23,42,0.04)] transition focus-within:border-[#3033a1] focus-within:ring-4 focus-within:ring-[#3033a1]/10">
        <input
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-slate-950 outline-none placeholder:font-medium placeholder:text-slate-400"
          type={type}
          value={value}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
        />
        {right}
      </div>
    </label>
  );
}

export default function NewUserPage() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ requestId?: string; message: string } | null>(null);

  const update = (key: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (form.password !== form.confirmPassword) {
      setError("Password and confirm password must match.");
      return;
    }
    if (form.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/user-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...form,
          loginId: form.loginId.trim().toUpperCase()
        })
      });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        requestId?: string;
      };
      if (!response.ok || result.ok === false) {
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
    <main className="min-h-screen bg-[#f3f6fc] px-4 py-6 text-stone-950">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-[980px] items-center justify-center">
        <section className="grid w-full overflow-hidden rounded-[28px] border border-stone-200 bg-white shadow-[0_24px_65px_rgba(35,49,40,0.14)] lg:grid-cols-[0.9fr_1.1fr]">
          <div className="relative hidden overflow-hidden bg-[linear-gradient(135deg,#1b2350_0%,#1e3a8a_55%,#2563eb_100%)] px-8 py-10 text-white lg:block">
            <div className="absolute -left-20 top-10 h-56 w-56 rounded-full bg-white/12 blur-2xl" />
            <div className="absolute bottom-10 right-[-70px] h-64 w-64 rounded-full bg-sky-200/16 blur-2xl" />
            <div className="relative z-10 flex h-full flex-col justify-between">
              <div>
                <div className="flex h-[96px] w-[96px] items-center justify-center overflow-hidden rounded-full border border-white/80 bg-white p-[9%] shadow-[0_18px_38px_rgba(15,23,42,0.18)]">
                  <img className="h-full w-full rounded-[24%] object-contain" src={SCHOOL_LOGO_SRC} alt={`${SCHOOL_NAME} logo`} />
                </div>
                <h1 className="mt-6 text-2xl font-extrabold leading-tight tracking-[-0.02em]">{PRODUCT_NAME}</h1>
                <p className="mt-1 text-sm font-semibold text-blue-100">{SCHOOL_DISPLAY_NAME}</p>
                <p className="mt-1 text-xs font-bold tracking-[0.08em] text-blue-200">Authorized Access Only</p>
              </div>
              <div className="rounded-[18px] border border-white/20 bg-white/12 p-5 backdrop-blur-md">
                <ShieldCheck className="h-8 w-8 text-blue-100" />
                <p className="mt-4 text-lg font-extrabold leading-7">
                  New accounts are created only after admin verification.
                </p>
                <p className="mt-2 text-sm font-medium leading-6 text-blue-100">
                  Your password is stored securely by Firebase Authentication and is never saved in the request record.
                </p>
              </div>
            </div>
          </div>

          <div className="px-5 py-7 sm:px-9 lg:px-11 lg:py-10">
            <div className="mx-auto max-w-[470px]">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 text-sm font-bold text-[#3033a1] hover:text-[#20226f]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to login
              </Link>

              {success ? (
                <div className="mt-8">
                  <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-50 text-green-700 shadow-[inset_0_10px_28px_rgba(22,163,74,0.08)]">
                    <CheckCircle2 className="h-11 w-11" strokeWidth={2.4} />
                  </div>
                  <div className="mt-6 text-center">
                    <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-green-700">Request sent</p>
                    <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.02em] text-stone-950">Waiting for admin approval</h2>
                    <p className="mt-4 text-base font-medium leading-7 text-stone-600">{success.message}</p>
                  </div>
                  <div className="mt-6 rounded-[18px] border border-blue-100 bg-blue-50/80 px-5 py-4 text-sm font-semibold leading-6 text-blue-800">
                    {success.requestId ? `Request ID: ${success.requestId}. ` : ""}
                    You can login with the same Login ID after the admin approves your account.
                  </div>
                  <Link
                    href="/login"
                    className="mt-7 flex h-[52px] w-full items-center justify-center gap-3 rounded-[15px] bg-[linear-gradient(100deg,#1b2350_0%,#2563eb_100%)] px-5 text-base font-extrabold text-white shadow-[0_16px_32px_rgba(37,99,235,0.3)] transition hover:-translate-y-0.5"
                  >
                    <ArrowLeft className="h-5 w-5" />
                    Back to login
                  </Link>
                </div>
              ) : (
                <>
                  <div className="mt-6 text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                      <UserPlus className="h-8 w-8" strokeWidth={2.4} />
                    </div>
                    <p className="mt-4 text-xs font-extrabold uppercase tracking-[0.2em] text-blue-700">New user</p>
                    <h2 className="mt-2 text-3xl font-extrabold tracking-[-0.02em] text-stone-950">Request an account</h2>
                    <p className="mt-3 text-sm font-medium leading-6 text-stone-600">
                      Enter your details. The admin will verify the request and create your login.
                    </p>
                  </div>

                  <form onSubmit={submit} className="mt-6 space-y-3.5">
                    <Field label="Full name" value={form.fullName} onChange={(value) => update("fullName", value)} placeholder="Enter full name" autoComplete="name" />
                    <Field
                      label="Login ID"
                      value={form.loginId}
                      onChange={(value) => update("loginId", value.toUpperCase())}
                      placeholder="Example: TCH1042"
                      autoComplete="username"
                    />
                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <Field label="Phone number" value={form.phone} onChange={(value) => update("phone", value)} placeholder="10-digit mobile number" type="tel" autoComplete="tel" />
                      <Field label="Email (optional)" value={form.email} onChange={(value) => update("email", value)} placeholder="name@email.com" type="email" required={false} autoComplete="email" />
                    </div>
                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-extrabold uppercase tracking-[0.12em] text-slate-500">Role *</span>
                        <select
                          className="h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-[15px] font-semibold text-slate-950 outline-none transition focus:border-[#3033a1] focus:ring-4 focus:ring-[#3033a1]/10"
                          value={form.role}
                          onChange={(event) => update("role", event.target.value)}
                        >
                          {ROLE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </label>
                      <Field
                        label={form.role === "teacher" ? "Subject *" : "Subject (optional)"}
                        value={form.subject}
                        onChange={(value) => update("subject", value)}
                        placeholder="Example: Mathematics"
                        required={form.role === "teacher"}
                      />
                    </div>
                    <Field label="Address (optional)" value={form.address} onChange={(value) => update("address", value)} placeholder="Village / town" required={false} autoComplete="street-address" />
                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <Field
                        label="Password"
                        value={form.password}
                        onChange={(value) => update("password", value)}
                        placeholder="At least 8 characters"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        right={
                          <button
                            type="button"
                            className="rounded-full p-1.5 text-stone-500 hover:bg-[#eef0ff] hover:text-[#3033a1]"
                            onClick={() => setShowPassword((value) => !value)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        }
                      />
                      <Field
                        label="Confirm password"
                        value={form.confirmPassword}
                        onChange={(value) => update("confirmPassword", value)}
                        placeholder="Re-enter password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                      />
                    </div>

                    {error && (
                      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        {error}
                      </div>
                    )}

                    <button
                      disabled={loading}
                      className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[15px] bg-[linear-gradient(100deg,#1b2350_0%,#2563eb_100%)] px-5 text-base font-extrabold text-white shadow-[0_16px_32px_rgba(37,99,235,0.3)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <UserPlus className="h-5 w-5" />}
                      {loading ? "Sending request..." : "Send request to admin"}
                    </button>
                    <p className="text-center text-xs font-medium leading-5 text-stone-500">
                      The account stays disabled until an admin approves it. You will use this same Login ID and password after approval.
                    </p>
                  </form>
                </>
              )}

              <p className="mt-6 text-center text-xs font-medium text-stone-500">{FOOTER_LINE}</p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
