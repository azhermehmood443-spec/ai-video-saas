// ─────────────────────────────────────────────
// Shared domain types used across client & server
// ─────────────────────────────────────────────

export type AspectRatio = "16:9" | "9:16" | "1:1";

export type VideoStyle =
  | "cinematic"
  | "anime"
  | "3d-render"
  | "photorealistic"
  | "cyberpunk";

export type VideoDuration = 5 | 10;

export type GenerationStatus =
  | "queued"
  | "processing"
  | "succeeded"
  | "failed";

/** Payload sent from the dashboard UI to /api/generate-video */
export interface GenerateVideoRequest {
  prompt: string;
  aspectRatio: AspectRatio;
  style: VideoStyle;
  duration: VideoDuration;
}

/** Response returned once generation completes (route polls internally) */
export interface GenerateVideoResponse {
  id: string;
  status: GenerationStatus;
  videoUrl: string | null;
  error?: string;
}

/** Row shape for the `videos` table in Supabase */
export interface VideoRecord {
  id: string;
  user_id: string;
  prompt: string;
  style: VideoStyle;
  aspect_ratio: AspectRatio;
  duration: VideoDuration;
  video_url: string | null;
  status: GenerationStatus;
  created_at: string;
}

/** Row shape for the `user_credits` table in Supabase */
export interface UserCredits {
  user_id: string;
  credits: number;
  updated_at: string;
}
