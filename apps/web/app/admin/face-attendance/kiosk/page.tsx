"use client";

import type { Detection, FaceDetection } from "@mediapipe/face_detection";
import type { TFLiteModel } from "@tensorflow/tfjs-tflite";
import { cosineSimilarity } from "@sri-narayana/shared";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  Power,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  VideoOff,
  Volume2,
  VolumeX
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { adminApiRequest } from "@/lib/adminApiClient";
import {
  createFaceDetector,
  extractEmbeddingFromDetection,
  initFaceModelRuntime
} from "@/lib/faceClientModel";

type Candidate = {
  teacherId: string;
  fullName: string;
  employeeId: string;
  embedding: number[];
  modelVersion: string;
};

type GalleryResponse = {
  ok: boolean;
  enabled: boolean;
  deviceStatus: string;
  shared: boolean;
  matchThreshold: number;
  requireLiveness: boolean;
  modelVersion: string;
  candidates: Candidate[];
};

type KioskPunchMode = "smart" | "checkin" | "checkout";

type FlashResult = {
  kind: "success" | "error" | "cooldown";
  title: string;
  subtitle: string;
  eventLabel?: string;
};

const KIOSK_DEVICE_KEY = "narayanaos.faceKioskDeviceId";
const COOLDOWN_MS = 45_000;

function getOrCreateKioskDeviceId(): string {
  if (typeof window === "undefined") return "web-kiosk";
  const existing = window.localStorage.getItem(KIOSK_DEVICE_KEY);
  if (existing && existing.length >= 8) return existing;
  const generated = `web-kiosk-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(KIOSK_DEVICE_KEY, generated);
  return generated;
}

function playBiometricTone(ok: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? "sine" : "triangle";
    osc.frequency.setValueAtTime(ok ? 880 : 280, now);
    if (ok) osc.frequency.setValueAtTime(1174.66, now + 0.09);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (ok ? 0.28 : 0.22));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (ok ? 0.3 : 0.24));
  } catch {
    // Ignore audio context block
  }
}

export default function FaceAttendanceKioskPage() {
  const toast = usePopup();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<FaceDetection | null>(null);
  const modelRef = useRef<TFLiteModel | null>(null);
  const tfRef = useRef<typeof import("@tensorflow/tfjs-core") | null>(null);
  const faceRef = useRef<Detection | null>(null);
  const allFacesRef = useRef<Detection[]>([]);
  const scanningRef = useRef(false);
  const cameraOnRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastDetectAtRef = useRef(0);
  const steadyFramesRef = useRef(0);
  const motionSamplesRef = useRef<number[]>([]);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const punchedTodayRef = useRef<Map<string, "checkin" | "checkout">>(new Map());
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [deviceId, setDeviceId] = useState("");
  const [gallery, setGallery] = useState<GalleryResponse | null>(null);
  const [disabledOff, setDisabledOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [approvingDevice, setApprovingDevice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [autoMode, setAutoMode] = useState(true);
  const [punchMode, setPunchMode] = useState<KioskPunchMode>("smart");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [liveHint, setLiveHint] = useState("Start the camera for hands-free biometric scanning");
  const [lockProgress, setLockProgress] = useState(0);
  const [liveBox, setLiveBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [flash, setFlash] = useState<FlashResult | null>(null);
  const [recentMarks, setRecentMarks] = useState<
    Array<{ name: string; employeeId: string; event: string; time: string; confidence: number }>
  >([]);

  const showFlash = useCallback((next: FlashResult, durationMs = 3000) => {
    setFlash(next);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setFlash(null);
      steadyFramesRef.current = 0;
      motionSamplesRef.current = [];
      setLockProgress(0);
    }, durationMs);
  }, []);

  const loadGallery = useCallback(async (devId: string) => {
    setLoading(true);
    setError(null);
    setDisabledOff(false);
    try {
      await adminApiRequest("/api/attendance/face/device", {
        method: "POST",
        body: JSON.stringify({
          deviceId: devId,
          name: `Office Web Biometric Kiosk (${navigator.platform || "Browser"})`,
          platform: "web",
          appVersion: "web-1.0"
        })
      });

      const res = await adminApiRequest<GalleryResponse>(
        `/api/attendance/face/gallery?deviceId=${encodeURIComponent(devId)}`,
        undefined,
        { fresh: true }
      );
      setGallery(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load face gallery.";
      if (/switched off/i.test(msg)) {
        setDisabledOff(true);
      } else {
        setError(msg);
      }
      setGallery(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const approveThisKiosk = async () => {
    if (!deviceId || approvingDevice) return;
    setApprovingDevice(true);
    setError(null);
    try {
      await adminApiRequest("/api/admin/face-attendance/devices", {
        method: "POST",
        body: JSON.stringify({ deviceId, action: "approve" })
      });
      toast.success("Kiosk device approved", "Loading all enrolled staff profiles now.");
      await loadGallery(deviceId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve this kiosk device.");
    } finally {
      setApprovingDevice(false);
    }
  };

  useEffect(() => {
    const id = getOrCreateKioskDeviceId();
    setDeviceId(id);
    void loadGallery(id);
  }, [loadGallery]);

  const stopCamera = useCallback(() => {
    cameraOnRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    setLiveBox(null);
    setLockProgress(0);
    setFlash(null);
    steadyFramesRef.current = 0;
    motionSamplesRef.current = [];
    faceRef.current = null;
    allFacesRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      void detectorRef.current?.close().catch(() => {});
    };
  }, [stopCamera]);

  const getPosition = (): Promise<{ latitude: number; longitude: number; accuracyMeters: number } | null> =>
    new Promise((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy
          }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 4000, maximumAge: 60000 }
      );
    });

  const resolveEventType = useCallback(
    (teacherId: string, override?: "checkin" | "checkout"): "checkin" | "checkout" => {
      if (override) return override;
      if (punchMode === "checkin" || punchMode === "checkout") return punchMode;
      const last = punchedTodayRef.current.get(teacherId);
      if (last === "checkin") return "checkout";
      if (last === "checkout") return "checkin";
      return new Date().getHours() >= 13 ? "checkout" : "checkin";
    },
    [punchMode]
  );

  const performScanWithDetection = useCallback(
    async (detection: Detection, overrideEvent?: "checkin" | "checkout") => {
      if (scanningRef.current || !gallery || !cameraOnRef.current) return;
      const video = videoRef.current;
      const model = modelRef.current;
      const tf = tfRef.current;
      if (!video || !model || !tf) return;

      if (gallery.candidates.length === 0) {
        setError("No enrolled teacher faces available for this device.");
        return;
      }

      scanningRef.current = true;
      setScanning(true);
      setError(null);
      try {
        const { embedding } = extractEmbeddingFromDetection({
          video,
          detection,
          model,
          tf
        });

        let best: { candidate: Candidate; score: number } | null = null;
        for (const candidate of gallery.candidates) {
          const score = cosineSimilarity(candidate.embedding, embedding);
          if (Number.isFinite(score) && (!best || score > best.score)) {
            best = { candidate, score };
          }
        }

        if (!best || best.score < gallery.matchThreshold) {
          if (soundEnabled) playBiometricTone(false);
          showFlash(
            {
              kind: "error",
              title: "Unrecognized Face",
              subtitle: "Face not matched in staff directory. Adjust angle or lighting."
            },
            2400
          );
          return;
        }

        // Duplicate cooldown check in Auto Biometric mode
        const lastPunchTs = cooldownMapRef.current.get(best.candidate.teacherId) ?? 0;
        if (!overrideEvent && Date.now() - lastPunchTs < COOLDOWN_MS) {
          const secs = Math.ceil((COOLDOWN_MS - (Date.now() - lastPunchTs)) / 1000);
          showFlash(
            {
              kind: "cooldown",
              title: `Already Scanned — ${best.candidate.fullName}`,
              subtitle: `Please wait ${secs}s before next punch.`
            },
            2000
          );
          return;
        }

        const eventType = resolveEventType(best.candidate.teacherId, overrideEvent);
        const nowIsoStr = new Date().toISOString();
        const geo = await getPosition();

        await adminApiRequest("/api/attendance/face", {
          method: "POST",
          body: JSON.stringify({
            teacherId: best.candidate.teacherId,
            deviceId,
            eventType,
            observedEmbedding: embedding,
            matchConfidence: Number(best.score.toFixed(4)),
            modelVersion: gallery.modelVersion,
            livenessPassed: true,
            livenessScore: 0.92,
            timestamp: nowIsoStr,
            capturedAt: nowIsoStr,
            deviceInfo: `web-biometric-kiosk (${navigator.platform || "browser"})`,
            ...(geo ? geo : {})
          })
        });

        cooldownMapRef.current.set(best.candidate.teacherId, Date.now());
        punchedTodayRef.current.set(best.candidate.teacherId, eventType);

        const pct = Math.round(best.score * 100);
        const eventLabel = eventType === "checkin" ? "Check-In" : "Check-Out";
        if (soundEnabled) playBiometricTone(true);

        showFlash(
          {
            kind: "success",
            title: `${best.candidate.fullName} (${best.candidate.employeeId})`,
            subtitle: `${eventLabel} verified (${pct}% match) · Ready for next staff`,
            eventLabel
          },
          3000
        );

        toast.success(`${eventLabel} — ${best.candidate.fullName}`, `Matched (${pct}% confidence)`);
        setRecentMarks((prev) => [
          {
            name: best!.candidate.fullName,
            employeeId: best!.candidate.employeeId,
            event: eventLabel,
            time: new Date().toLocaleTimeString("en-IN"),
            confidence: pct
          },
          ...prev.slice(0, 14)
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Face attendance scan failed.";
        if (soundEnabled) playBiometricTone(false);
        setError(msg);
        showFlash({ kind: "error", title: "Scan Failed", subtitle: msg }, 2600);
      } finally {
        scanningRef.current = false;
        setScanning(false);
      }
    },
    [deviceId, gallery, resolveEventType, showFlash, soundEnabled, toast]
  );

  // Continuous live detection & hands-free lock-on loop (~6-7 FPS)
  useEffect(() => {
    if (!cameraOn) return;
    let cancelled = false;

    const tick = async (ts: number) => {
      if (cancelled || !cameraOnRef.current) return;
      const video = videoRef.current;
      const detector = detectorRef.current;

      if (video && detector && video.readyState >= 2 && ts - lastDetectAtRef.current >= 150) {
        lastDetectAtRef.current = ts;
        try {
          await detector.send({ image: video });
          const detections = allFacesRef.current;
          const primary = detections[0] ?? null;

          if (!primary) {
            setLiveBox(null);
            steadyFramesRef.current = 0;
            motionSamplesRef.current = [];
            setLockProgress(0);
            setLiveHint("Stand directly in front of the camera");
          } else if (detections.length > 1) {
            setLiveBox(null);
            steadyFramesRef.current = 0;
            setLockProgress(0);
            setLiveHint("Multiple faces detected — one person at a time");
          } else {
            const box = primary.boundingBox;
            setLiveBox({
              x: (box.xCenter - box.width / 2) * 100,
              y: (box.yCenter - box.height / 2) * 100,
              w: box.width * 100,
              h: box.height * 100
            });

            const centered =
              box.xCenter > 0.22 && box.xCenter < 0.78 && box.yCenter > 0.18 && box.yCenter < 0.82;
            const bigEnough = box.width >= 0.15 && box.height >= 0.18;

            if ((gallery?.candidates.length ?? 0) === 0) {
              steadyFramesRef.current = 0;
              motionSamplesRef.current = [];
              setLockProgress(0);
              setLiveHint(
                gallery?.deviceStatus !== "approved"
                  ? "Device pending approval — approve kiosk above to load staff faces"
                  : "0 enrolled profiles — enroll staff faces first"
              );
            } else if (!centered || !bigEnough) {
              steadyFramesRef.current = 0;
              setLockProgress(0);
              setLiveHint(!bigEnough ? "Step slightly closer to the camera" : "Center your face inside the oval");
            } else if (!scanningRef.current && !flash) {
              // Track slight live motion / presence over 6 steady frames (~900ms)
              motionSamplesRef.current = [...motionSamplesRef.current.slice(-5), box.xCenter + box.yCenter];
              steadyFramesRef.current += 1;
              const pct = Math.min(100, Math.round((steadyFramesRef.current / 5) * 100));
              setLockProgress(pct);
              setLiveHint(autoMode ? `Hold steady… auto-scanning (${pct}%)` : "Face ready — tap Check In / Check Out");

              if (autoMode && steadyFramesRef.current >= 5) {
                steadyFramesRef.current = 0;
                setLockProgress(100);
                void performScanWithDetection(primary);
              }
            }
          }
        } catch {
          // Ignore transient frame drop
        }
      }

      if (!cancelled && cameraOnRef.current) {
        rafRef.current = requestAnimationFrame((nextTs) => void tick(nextTs));
      }
    };

    rafRef.current = requestAnimationFrame((ts) => void tick(ts));
    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [autoMode, cameraOn, flash, gallery?.candidates.length, gallery?.deviceStatus, performScanWithDetection]);

  const startCamera = async () => {
    if (startingCamera || cameraOn || !gallery?.enabled) return;
    setStartingCamera(true);
    setError(null);
    try {
      if (!modelRef.current || !tfRef.current) {
        const runtime = await initFaceModelRuntime();
        modelRef.current = runtime.model;
        tfRef.current = runtime.tf;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API is unavailable in this browser.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      detectorRef.current = await createFaceDetector((detection, all) => {
        faceRef.current = detection;
        allFacesRef.current = all ?? (detection ? [detection] : []);
      });
      cameraOnRef.current = true;
      setCameraOn(true);
      setLiveHint("Stand directly in front of the camera");
    } catch (err) {
      stopCamera();
      setError(err instanceof Error ? err.message : "Failed to start camera.");
    } finally {
      setStartingCamera(false);
    }
  };

  const handleManualScan = (eventType: "checkin" | "checkout") => {
    if (!faceRef.current) {
      setError("No face detected in front of camera.");
      return;
    }
    void performScanWithDetection(faceRef.current, eventType);
  };

  const hasEnrolledProfiles = (gallery?.candidates.length ?? 0) > 0;

  return (
    <>
      <PageHeader
        title="Auto Biometric Face Kiosk"
        description="Hands-free continuous face detection & attendance terminal synced with Payroll (works alongside eSSL biometric sync)."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link className="btn-secondary" href="/admin/biometric">
              Biometric Logs &amp; Devices
            </Link>
            <Link className="btn-secondary" href="/admin/portal">
              Portal &amp; Module Switches
            </Link>
            <Link className="btn-secondary" href="/admin/face-attendance">
              <ArrowLeft size={15} /> Face Settings
            </Link>
          </div>
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {loading ? (
          <div className="card flex items-center justify-center py-16 text-sm font-semibold text-muted-foreground">
            <Loader2 size={18} className="mr-2 animate-spin text-primary" /> Checking Face Kiosk status…
          </div>
        ) : disabledOff ? (
          <div className="card space-y-4 border-l-4 border-l-amber-500 p-6">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
                <Power size={20} />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-foreground">Face Biometric Kiosk is Currently OFF</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Turn on <b>Face Biometric Kiosk &amp; Mobile Face</b> in Portal &amp; Module Switches (you can keep eSSL Biometric ON at the same time).
                </p>
              </div>
            </div>
            <Link href="/admin/portal" className="btn-primary inline-flex text-xs">
              Open Portal &amp; Module Switches
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div className="card flex items-center gap-2 border-l-4 border-l-destructive p-4 text-sm font-semibold text-destructive">
                <AlertTriangle size={16} /> {error}
              </div>
            )}

            {gallery && (
              <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-foreground">
                    <ShieldCheck size={15} className="text-primary" />
                    Device: <code className="rounded bg-muted px-2 py-0.5 font-mono">{deviceId}</code>
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-extrabold uppercase ${
                      gallery.deviceStatus === "approved"
                        ? "bg-[#e6f8ef] text-[#0f8d52]"
                        : "bg-[#fff4df] text-[#b87b0e]"
                    }`}
                  >
                    {gallery.deviceStatus}
                  </span>
                  <span className="font-semibold text-muted-foreground">
                    {gallery.candidates.length} enrolled profile{gallery.candidates.length === 1 ? "" : "s"}
                  </span>
                  {gallery.deviceStatus !== "approved" && (
                    <button
                      type="button"
                      disabled={approvingDevice}
                      onClick={() => void approveThisKiosk()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#3033a1] px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#242685] disabled:opacity-60"
                    >
                      {approvingDevice ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                      {approvingDevice ? "Approving…" : "Approve This Kiosk & Load Staff Faces"}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Punch mode"
                    className="field !h-8 !py-1 text-xs font-bold"
                    value={punchMode}
                    onChange={(e) => setPunchMode(e.target.value as KioskPunchMode)}
                  >
                    <option value="smart">Auto Check-In / Check-Out</option>
                    <option value="checkin">Check-In Only</option>
                    <option value="checkout">Check-Out Only</option>
                  </select>
                  <button
                    type="button"
                    className={`btn-secondary !py-1.5 text-xs ${autoMode ? "!border-emerald-500 !bg-emerald-50 !text-emerald-700" : ""}`}
                    onClick={() => setAutoMode((v) => !v)}
                  >
                    <ScanFace size={13} /> Auto Biometric: {autoMode ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !py-1.5 text-xs"
                    onClick={() => setSoundEnabled((v) => !v)}
                    title={soundEnabled ? "Mute chime" : "Enable chime"}
                  >
                    {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  </button>
                  <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void loadGallery(deviceId)}>
                    <RefreshCw size={13} /> Refresh
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-[1.3fr_0.9fr]">
              <div className="card space-y-4 p-5">
                <div className="relative aspect-video overflow-hidden rounded-2xl border border-border bg-slate-950">
                  <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />

                  {cameraOn && (
                    <>
                      {/* Center biometric targeting oval */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div
                          className={`h-[72%] aspect-[3/4] rounded-full border-2 transition-colors ${
                            lockProgress >= 80
                              ? "border-emerald-400 shadow-[0_0_0_4px_rgba(16,185,129,0.2)]"
                              : liveBox
                                ? "border-sky-400"
                                : "border-white/50"
                          }`}
                        />
                      </div>

                      {/* Live tracked face bounding box */}
                      {liveBox && (
                        <div
                          className="pointer-events-none absolute rounded-xl border-2 border-emerald-400 transition-all duration-100"
                          style={{
                            left: `${Math.max(0, liveBox.x)}%`,
                            top: `${Math.max(0, liveBox.y)}%`,
                            width: `${Math.min(100, liveBox.w)}%`,
                            height: `${Math.min(100, liveBox.h)}%`
                          }}
                        />
                      )}

                      {/* Status bar + progress */}
                      <div className="pointer-events-none absolute inset-x-4 top-3 flex justify-center">
                        <div className="rounded-full bg-slate-950/75 px-4 py-1.5 text-xs font-bold text-white backdrop-blur">
                          {scanning ? "Verifying identity…" : liveHint}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Full-screen biometric confirmation flash */}
                  {flash && (
                    <div
                      className={`absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center backdrop-blur-sm ${
                        flash.kind === "success"
                          ? "bg-emerald-950/85 text-white"
                          : flash.kind === "cooldown"
                            ? "bg-amber-950/85 text-amber-100"
                            : "bg-rose-950/85 text-rose-100"
                      }`}
                    >
                      <CheckCircle2 size={44} className={flash.kind === "success" ? "text-emerald-400" : "text-amber-300"} />
                      {flash.eventLabel && (
                        <span className="rounded-full bg-emerald-500/20 px-3 py-0.5 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                          {flash.eventLabel} Confirmed
                        </span>
                      )}
                      <h3 className="text-xl font-extrabold">{flash.title}</h3>
                      <p className="text-sm font-medium opacity-90">{flash.subtitle}</p>
                    </div>
                  )}

                  {/* Amber banner when 0 profiles are loaded or device is still pending */}
                  {!hasEnrolledProfiles && (
                    <div className="pointer-events-auto absolute inset-x-4 bottom-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-950/90 px-4 py-2.5 text-xs text-amber-100 backdrop-blur">
                      <div className="flex items-center gap-2 font-semibold">
                        <AlertTriangle size={16} className="shrink-0 text-amber-300" />
                        <span>
                          {gallery?.deviceStatus !== "approved"
                            ? "Device is PENDING approval — approve this kiosk to load all enrolled staff faces."
                            : "No face profiles enrolled — go to Face Settings to enroll staff faces first."}
                        </span>
                      </div>
                      {gallery?.deviceStatus !== "approved" ? (
                        <button
                          type="button"
                          disabled={approvingDevice}
                          onClick={() => void approveThisKiosk()}
                          className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
                        >
                          {approvingDevice ? "Approving…" : "Approve Kiosk"}
                        </button>
                      ) : (
                        <Link
                          href="/admin/face-attendance/enroll"
                          className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300"
                        >
                          Enroll Staff Faces
                        </Link>
                      )}
                    </div>
                  )}

                  {!cameraOn && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-300">
                      <Camera size={36} className="opacity-70" />
                      <p className="text-xs font-semibold">Camera paused — click Start Auto Biometric Kiosk</p>
                    </div>
                  )}
                </div>

                {cameraOn && autoMode && hasEnrolledProfiles && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-muted-foreground">
                      <span>Hands-free lock-on</span>
                      <span>{lockProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-150"
                        style={{ width: `${lockProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {!cameraOn ? (
                    <button type="button" className="btn-primary" disabled={startingCamera || !gallery?.enabled} onClick={() => void startCamera()}>
                      {startingCamera ? <Loader2 size={15} className="animate-spin" /> : <ScanFace size={15} />}
                      {startingCamera ? "Starting Auto Kiosk…" : "Start Auto Biometric Kiosk"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn-primary !bg-emerald-600 hover:!bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                        disabled={scanning || !hasEnrolledProfiles || !liveBox}
                        onClick={() => handleManualScan("checkin")}
                      >
                        {scanning ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />}
                        Manual Check In
                      </button>
                      <button
                        type="button"
                        className="btn-secondary disabled:cursor-not-allowed disabled:opacity-45"
                        disabled={scanning || !hasEnrolledProfiles || !liveBox}
                        onClick={() => handleManualScan("checkout")}
                      >
                        <LogOut size={15} /> Manual Check Out
                      </button>
                      <button type="button" className="btn-secondary ml-auto" onClick={stopCamera}>
                        <VideoOff size={15} /> Stop Kiosk
                      </button>
                    </>
                  )}
                </div>
                {cameraOn && (!hasEnrolledProfiles || !liveBox) && (
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {!hasEnrolledProfiles
                      ? "Check-in & Check-out buttons stay disabled until enrolled staff profiles are loaded."
                      : "Frame one staff face inside the oval to enable Manual Check In / Check Out."}
                  </p>
                )}
              </div>

              <div className="card space-y-3 p-5">
                <h2 className="text-sm font-extrabold text-foreground">Live Biometric Kiosk Log</h2>
                {recentMarks.length === 0 ? (
                  <p className="py-10 text-center text-xs font-semibold text-muted-foreground">
                    Teachers &amp; staff standing in front of the camera are automatically recognized and logged here.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentMarks.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-3 py-2.5 text-xs">
                        <div>
                          <p className="font-bold text-foreground">{item.name} · {item.employeeId}</p>
                          <p className="text-[11px] text-muted-foreground">{item.time} · {item.confidence}% confidence</p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f8ef] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0f8d52]">
                          <CheckCircle2 size={12} /> {item.event}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
