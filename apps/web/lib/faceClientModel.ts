"use client";

import type { Detection, FaceDetection } from "@mediapipe/face_detection";
import type { TFLiteModel } from "@tensorflow/tfjs-tflite";

export interface FaceModelRuntime {
  tf: typeof import("@tensorflow/tfjs-core");
  model: TFLiteModel;
  detector: FaceDetection;
  getLatestFace: () => Detection | null;
  dispose: () => void;
}

/**
 * Loads `@tensorflow/tfjs-tflite` (`/models/mobilefacenet.tflite`) and
 * `@mediapipe/face_detection` once per camera session so Enrollment and Web Kiosk share one pipeline.
 */
export async function initFaceModelRuntime(): Promise<{
  tf: typeof import("@tensorflow/tfjs-core");
  model: TFLiteModel;
}> {
  const tf = await import("@tensorflow/tfjs-core");
  await import("@tensorflow/tfjs-backend-cpu");
  const tflite = await import("@tensorflow/tfjs-tflite/dist/tf-tflite.fesm.js");
  tflite.setWasmPath("/models/");
  await tf.setBackend("cpu");
  await tf.ready();
  const model = await tflite.loadTFLiteModel("/models/mobilefacenet.tflite");
  return { tf, model };
}

export async function createFaceDetector(
  onFace: (detection: Detection | null, allDetections?: Detection[]) => void
): Promise<FaceDetection> {
  const { FaceDetection: FaceDetector } = await import("@mediapipe/face_detection");
  const detector = new FaceDetector({
    locateFile: (file) => `/mediapipe/face_detection/${file}`
  });
  detector.setOptions({
    model: "short",
    selfieMode: false,
    minDetectionConfidence: 0.6
  });
  detector.onResults((results) => {
    const detections = results.detections ?? [];
    onFace(detections[0] ?? null, detections);
  });
  await detector.initialize();
  return detector;
}

export function extractEmbeddingFromDetection(params: {
  video: HTMLVideoElement;
  detection: Detection;
  model: TFLiteModel;
  tf: typeof import("@tensorflow/tfjs-core");
}): { embedding: number[]; quality: number } {
  const { video, detection, model, tf } = params;
  const videoWidth = video.videoWidth;
  const videoHeight = video.videoHeight;
  if (!videoWidth || !videoHeight) {
    throw new Error("The camera is not ready yet.");
  }

  const box = detection.boundingBox;
  const centerX = box.xCenter * videoWidth;
  const centerY = box.yCenter * videoHeight;
  const boxWidth = box.width * videoWidth;
  const boxHeight = box.height * videoHeight;
  let side = Math.max(boxWidth, boxHeight) * 1.35;
  side = Math.max(112, Math.min(side, Math.min(videoWidth, videoHeight)));
  const sx = Math.max(0, Math.min(videoWidth - side, centerX - side / 2));
  const sy = Math.max(0, Math.min(videoHeight - side, centerY - side / 2));

  const canvas = document.createElement("canvas");
  canvas.width = 112;
  canvas.height = 112;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare camera frame.");
  context.drawImage(video, sx, sy, side, side, 0, 0, 112, 112);

  const embedding = tf.tidy(() => {
    const pixels = tf.cast(tf.browser.fromPixels(canvas), "float32");
    const input = tf.sub(tf.div(tf.expandDims(pixels, 0), 127.5), 1);
    const output = model.predict(input) as import("@tensorflow/tfjs-core").Tensor;
    return Array.from(output.dataSync());
  });

  if (embedding.length < 64) {
    throw new Error("The face model returned an invalid result.");
  }
  const quality = Math.max(0, Math.min(1, (side / Math.min(videoWidth, videoHeight)) * 1.8));
  return { embedding, quality };
}

export async function extractFaceEmbeddingFromVideo(params: {
  video: HTMLVideoElement;
  detector: FaceDetection;
  model: TFLiteModel;
  tf: typeof import("@tensorflow/tfjs-core");
  getLatestDetection: () => Detection | null;
}): Promise<{ embedding: number[]; quality: number }> {
  const { video, detector, model, tf, getLatestDetection } = params;
  await detector.send({ image: video });
  await new Promise((resolve) => window.setTimeout(resolve, 120));
  const detection = getLatestDetection();
  if (!detection) {
    throw new Error("No face detected. Move closer, face the camera, and use good light.");
  }
  return extractEmbeddingFromDetection({ video, detection, model, tf });
}
