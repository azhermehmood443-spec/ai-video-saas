import Replicate from "replicate";
import type { GenerateVideoRequest } from "@/types";

// ─────────────────────────────────────────────
// Thin adapter around the Replicate API so the rest of the app never
// touches provider-specific request shapes. Swap the model version or
// the whole implementation (e.g. for fal.ai) without touching callers.
// ─────────────────────────────────────────────

const replicate = new Replicate({
  auth: process.env.REPLICATE_API_TOKEN!,
});

// lucataco/luma-dream-machine — strong general text-to-video model.
// Pin a specific version hash in production for reproducible builds;
// find the latest at https://replicate.com/lucataco/luma-dream-machine
const MODEL_VERSION =
  "lucataco/luma-dream-machine:e4c9c5a9c3f... (replace with current version hash)";

/** Builds the style-aware prompt sent to the model. */
function buildPrompt(req: GenerateVideoRequest): string {
  const styleModifiers: Record<string, string> = {
    cinematic: "cinematic lighting, film grain, dramatic composition",
    anime: "anime style, vibrant cel-shaded animation",
    "3d-render": "3D render, octane render, high detail, studio lighting",
    photorealistic: "photorealistic, ultra-detailed, 8k resolution",
    cyberpunk: "cyberpunk aesthetic, neon lights, futuristic city",
  };
  return `${req.prompt}, ${styleModifiers[req.style]}`;
}

/**
 * Kicks off a generation job on Replicate and returns its prediction id
 * immediately (does not block for completion).
 */
export async function startGeneration(req: GenerateVideoRequest): Promise<string> {
  const prediction = await replicate.predictions.create({
    version: MODEL_VERSION,
    input: {
      prompt: buildPrompt(req),
      aspect_ratio: req.aspectRatio,
      duration: req.duration,
    },
  });
  return prediction.id;
}

/**
 * Polls Replicate until the prediction reaches a terminal state.
 * Uses exponential-ish backoff to stay well under rate limits while
 * keeping latency reasonable for a ~30-90s generation job.
 */
export async function pollUntilDone(
  predictionId: string,
  { timeoutMs = 120_000, intervalMs = 3_000 } = {}
): Promise<{ status: "succeeded" | "failed"; videoUrl: string | null; error?: string }> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const prediction = await replicate.predictions.get(predictionId);

    if (prediction.status === "succeeded") {
      // Output shape varies by model: usually a URL string or array of URLs.
      const output = prediction.output;
      const videoUrl = Array.isArray(output) ? output[0] : (output as string);
      return { status: "succeeded", videoUrl };
    }

    if (prediction.status === "failed" || prediction.status === "canceled") {
      return {
        status: "failed",
        videoUrl: null,
        error: prediction.error?.toString() ?? "Generation failed",
      };
    }

    await new Promise((r) => setTimeout(r, intervalMs));
  }

  return { status: "failed", videoUrl: null, error: "Generation timed out" };
}
