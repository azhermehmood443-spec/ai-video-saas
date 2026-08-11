import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { randomUUID } from "crypto";
import {
  createVideoRecord,
  updateVideoRecord,
  deductCredit,
} from "@/lib/supabase";
import { startGeneration, pollUntilDone } from "@/lib/video-provider";
import type { GenerateVideoRequest } from "@/types";

// ─────────────────────────────────────────────
// POST /api/generate-video
// 1. Authenticates the request via Clerk
// 2. Validates the request payload
// 3. Checks & deducts a credit
// 4. Creates a "queued" row in Supabase
// 5. Kicks off the Replicate job and polls until it finishes
// 6. Updates the row with the final status/URL and returns it
//
// This route intentionally does the polling server-side (rather than
// having the client poll a separate status endpoint) to keep the demo
// simple. For production, prefer returning the prediction id immediately
// and polling from a `/api/generate-video/[id]` GET route or a webhook,
// since a single serverless invocation can time out on long jobs.
// ─────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // 1. Auth check
  const { userId } = auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 2. Validate payload
  let body: GenerateVideoRequest;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { prompt, aspectRatio, style, duration } = body;

  if (!prompt || prompt.trim().length < 3) {
    return NextResponse.json(
      { error: "Prompt must be at least 3 characters" },
      { status: 400 }
    );
  }
  if (!["16:9", "9:16", "1:1"].includes(aspectRatio)) {
    return NextResponse.json({ error: "Invalid aspect ratio" }, { status: 400 });
  }
  if (![5, 10].includes(duration)) {
    return NextResponse.json({ error: "Invalid duration" }, { status: 400 });
  }

  const videoId = randomUUID();

  try {
    // 3. Credit check (throws INSUFFICIENT_CREDITS if balance is 0)
    await deductCredit(userId);

    // 4. Record the pending job so it shows up in history immediately
    await createVideoRecord({
      id: videoId,
      userId,
      prompt,
      style,
      aspectRatio,
      duration,
    });

    // 5. Kick off generation and wait for the result
    await updateVideoRecord(videoId, { status: "processing" });
    const predictionId = await startGeneration(body);
    const result = await pollUntilDone(predictionId);

    // 6. Persist the outcome
    await updateVideoRecord(videoId, {
      status: result.status,
      videoUrl: result.videoUrl,
    });

    if (result.status === "failed") {
      return NextResponse.json(
        { id: videoId, status: "failed", videoUrl: null, error: result.error },
        { status: 502 }
      );
    }

    return NextResponse.json({
      id: videoId,
      status: "succeeded",
      videoUrl: result.videoUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";

    if (message === "INSUFFICIENT_CREDITS") {
      return NextResponse.json(
        { error: "You're out of credits. Please purchase more to continue." },
        { status: 402 }
      );
    }

    // Best-effort: mark the record failed if it was already created
    try {
      await updateVideoRecord(videoId, { status: "failed", videoUrl: null });
    } catch {
      /* record may not have been created yet — safe to ignore */
    }

    console.error("generate-video error:", message);
    return NextResponse.json(
      { error: "Video generation failed. Please try again." },
      { status: 500 }
    );
  }
}
