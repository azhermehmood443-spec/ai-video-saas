import { createClient } from "@supabase/supabase-js";
import type { VideoRecord, GenerationStatus } from "@/types";

// ─────────────────────────────────────────────
// Two separate clients:
//  - `supabase` (anon key): safe for client components, respects RLS
//  - `supabaseAdmin` (service role): server-only, bypasses RLS.
//    NEVER import supabaseAdmin into a "use client" file.
// ─────────────────────────────────────────────

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false },
});

/**
 * Creates a new "queued" video row before generation starts so the
 * history UI can show a pending item immediately.
 */
export async function createVideoRecord(params: {
  id: string;
  userId: string;
  prompt: string;
  style: string;
  aspectRatio: string;
  duration: number;
}) {
  const { error } = await supabaseAdmin.from("videos").insert({
    id: params.id,
    user_id: params.userId,
    prompt: params.prompt,
    style: params.style,
    aspect_ratio: params.aspectRatio,
    duration: params.duration,
    status: "queued",
    video_url: null,
  });
  if (error) throw new Error(`Failed to create video record: ${error.message}`);
}

/** Updates a video row's status and, once ready, its final URL. */
export async function updateVideoRecord(
  id: string,
  updates: { status: GenerationStatus; videoUrl?: string | null }
) {
  const { error } = await supabaseAdmin
    .from("videos")
    .update({ status: updates.status, video_url: updates.videoUrl ?? null })
    .eq("id", id);
  if (error) throw new Error(`Failed to update video record: ${error.message}`);
}

/** Fetches a user's generation history, most recent first. */
export async function getUserVideos(userId: string): Promise<VideoRecord[]> {
  const { data, error } = await supabaseAdmin
    .from("videos")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Failed to fetch videos: ${error.message}`);
  return data ?? [];
}

/** Reads the current credit balance, creating a default row if missing. */
export async function getUserCredits(userId: string): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from("user_credits")
    .select("credits")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error(`Failed to fetch credits: ${error.message}`);

  if (!data) {
    // First-time user: seed with 5 free credits.
    await supabaseAdmin.from("user_credits").insert({ user_id: userId, credits: 5 });
    return 5;
  }
  return data.credits;
}

/** Atomically decrements credits; throws if the user has none left. */
export async function deductCredit(userId: string) {
  const current = await getUserCredits(userId);
  if (current <= 0) {
    throw new Error("INSUFFICIENT_CREDITS");
  }
  const { error } = await supabaseAdmin
    .from("user_credits")
    .update({ credits: current - 1, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(`Failed to deduct credit: ${error.message}`);
}

/** Adds credits after a successful Stripe checkout (called from webhook). */
export async function addCredits(userId: string, amount: number) {
  const current = await getUserCredits(userId);
  const { error } = await supabaseAdmin
    .from("user_credits")
    .update({ credits: current + amount, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(`Failed to add credits: ${error.message}`);
}
