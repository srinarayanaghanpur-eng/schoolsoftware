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
  VideoOff
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { adminApiRequest } from "@/lib/adminApiClient";
import {
  createFaceDetector,
  extractFaceEmbeddingFromVideo,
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

const KIOSK_DEVICE_KEY = "narayanaos.faceKioskDeviceId";

function getOrCreateKioskDeviceId(): string {
  if (typeof window === "undefined") return "web-kiosk";
  const existing = window.localStorage.getItem(KIOSK_DEVICE_KEY);
  if (existing && existing.length >= 8) return existing;
  const generated = `web-kiosk-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(KIOSK_DEVICE_KEY, generated);
  return generated;
}

export default function FaceAttendanceKioskPage() {
  const toast = usePopup();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<FaceDetection | null>(null);
  const modelRef = useRef<TFLiteModel | null>(null);
  const tfRef = useRef<typeof import("@tensorflow/tfjs-core") | null>(null);
  const faceRef = useRef<Detection | null>(null);

  const [deviceId, setDeviceId] = useState("");
  const [gallery, setGallery] = useState<GalleryResponse | null>(null);
  const [disabledOff, setDisabledOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [livenessConfirmed, setLivenessConfirmed] = useState(false);
  const [recentMarks, setRecentMarks] = useState<Array<{ name: string; event: string; time: string; confidence: number }>>([]);

  const loadGallery = useCallback(async (devId: string) => {
    setLoading(true);
    setError(null);
    setDisabledOff(false);
    try {
      await adminApiRequest("/api/attendance/face/device", {
        method: "POST",
        body: JSON.stringify({
          deviceId: devId,
          name: `Office Web Kiosk (${navigator.platform || "Browser"})`,
          platform: "web"
        })
      }).catch(() => undefined);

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

  useEffect(() => {
    const id = getOrCreateKioskDeviceId();
    setDeviceId(id);
    void loadGallery(id);
  }, [loadGallery]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      void detectorRef.current?.close().catch(() => {});
    };
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    faceRef.current = null;
  };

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
      detectorRef.current = await createFaceDetector((detection) => {
        faceRef.current = detection;
      });
      setCameraOn(true);
    } catch (err) {
      stopCamera();
      setError(err instanceof Error ? err.message : "Failed to start camera.");
    } finally {
      setStartingCamera(false);
    }
  };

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

  const handleScan = async (eventType: "checkin" | "checkout") => {
    if (scanning || !gallery || !cameraOn) return;
    const video = videoRef.current;
    const detector = detectorRef.current;
    const model = modelRef.current;
    const tf = tfRef.current;
    if (!video || !detector || !model || !tf) return;

    if (gallery.candidates.length === 0) {
      setError("No enrolled teacher faces available for this device.");
      return;
    }

    setScanning(true);
    setError(null);
    try {
      const { embedding } = await extractFaceEmbeddingFromVideo({
        video,
        detector,
        model,
        tf,
        getLatestDetection: () => faceRef.current
      });

      let best: { candidate: Candidate; score: number } | null = null;
      for (const candidate of gallery.candidates) {
        const score = cosineSimilarity(candidate.embedding, embedding);
        if (Number.isFinite(score) && (!best || score > best.score)) {
          best = { candidate, score };
        }
      }

      if (!best || best.score < gallery.matchThreshold) {
        throw new Error("Face did not match any enrolled staff profile clearly. Please try again in good light.");
      }

      const geo = await getPosition();
      await adminApiRequest("/api/attendance/face", {
        method: "POST",
        body: JSON.stringify({
          teacherId: best.candidate.teacherId,
          deviceId,
          eventType,
          embedding,
          modelVersion: gallery.modelVersion,
          livenessPassed: !gallery.requireLiveness || livenessConfirmed,
          capturedAt: new Date().toISOString(),
          ...(geo ? geo : {})
        })
      });

      const pct = Math.round(best.score * 100);
      toast.success(
        `${eventType === "checkin" ? "Checked In" : "Checked Out"} — ${best.candidate.fullName}`,
        `Matched (${pct}% confidence) and verified on server.`
      );
      setRecentMarks((prev) => [
        {
          name: best!.candidate.fullName,
          event: eventType === "checkin" ? "Check-In" : "Check-Out",
          time: new Date().toLocaleTimeString("en-IN"),
          confidence: pct
        },
        ...prev.slice(0, 9)
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Face attendance scan failed.";
      setError(msg);
      toast.error("Scan failed", msg);
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Face Attendance Kiosk"
        description="Optional contactless check-in & check-out verified by on-device matching + server-side embedding check."
        action={
          <Link className="btn-secondary" href="/admin/face-attendance">
            <ArrowLeft size={15} /> Face Settings
          </Link>
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {loading ? (
          <div className="card flex items-center justify-center py-16 text-sm font-semibold text-muted-foreground">
            <Loader2 size={18} className="mr-2 animate-spin text-primary" /> Checking Face Attendance status…
          </div>
        ) : disabledOff ? (
          <div className="card space-y-4 border-l-4 border-l-amber-500 p-6">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
                <Power size={20} />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-foreground">Face Attendance is Currently OFF</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  The school currently uses eSSL Biometric Desktop sync as its primary punch source. Turn on Face Attendance in settings whenever you are ready to pilot this kiosk.
                </p>
              </div>
            </div>
            <Link href="/admin/face-attendance" className="btn-primary inline-flex text-xs">
              Open Face Attendance Controls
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
                    Device ID: <code className="rounded bg-muted px-2 py-0.5 font-mono">{deviceId}</code>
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
                    {gallery.candidates.length} enrolled face{gallery.candidates.length === 1 ? "" : "s"} loaded
                  </span>
                </div>
                <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void loadGallery(deviceId)}>
                  <RefreshCw size={13} /> Refresh Gallery
                </button>
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-[1.3fr_0.9fr]">
              <div className="card space-y-4 p-5">
                <div className="relative aspect-video overflow-hidden rounded-2xl border border-border bg-slate-950">
                  <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                  {!cameraOn && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-300">
                      <Camera size={36} className="opacity-70" />
                      <p className="text-xs font-semibold">Camera is paused</p>
                    </div>
                  )}
                </div>

                {gallery?.requireLiveness && (
                  <label className="flex items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs font-bold text-foreground">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={livenessConfirmed}
                      onChange={(e) => setLivenessConfirmed(e.target.checked)}
                    />
                    Live person verified (blink / slight movement confirmed before scan)
                  </label>
                )}

                <div className="flex flex-wrap gap-2">
                  {!cameraOn ? (
                    <button type="button" className="btn-primary" disabled={startingCamera || !gallery?.enabled} onClick={() => void startCamera()}>
                      {startingCamera ? <Loader2 size={15} className="animate-spin" /> : <ScanFace size={15} />}
                      {startingCamera ? "Starting Camera…" : "Start Kiosk Camera"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn-primary !bg-emerald-600 hover:!bg-emerald-700"
                        disabled={scanning}
                        onClick={() => void handleScan("checkin")}
                      >
                        {scanning ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />}
                        Scan &amp; Check In
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={scanning}
                        onClick={() => void handleScan("checkout")}
                      >
                        <LogOut size={15} /> Scan &amp; Check Out
                      </button>
                      <button type="button" className="btn-secondary ml-auto" onClick={stopCamera}>
                        <VideoOff size={15} /> Stop Camera
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="card space-y-3 p-5">
                <h2 className="text-sm font-extrabold text-foreground">Recent Kiosk Scans</h2>
                {recentMarks.length === 0 ? (
                  <p className="py-10 text-center text-xs font-semibold text-muted-foreground">
                    Scans completed in this session will appear here. All attendance logs sync directly with Payroll.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentMarks.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-3 py-2.5 text-xs">
                        <div>
                          <p className="font-bold text-foreground">{item.name}</p>
                          <p className="text-[11px] text-muted-foreground">{item.time} · {item.confidence}% match</p>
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
