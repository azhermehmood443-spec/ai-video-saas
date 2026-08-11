# Veo AI — Text-to-Video SaaS

A production-ready Next.js (App Router) app that turns text prompts into
AI-generated videos, with auth, credits, history, and Stripe billing.

## Tech Stack

- **Frontend:** Next.js 14 (App Router), React, Tailwind CSS, Framer Motion, Lucide Icons
- **Backend:** Next.js API Routes (Node runtime)
- **AI:** Replicate API (`lucataco/luma-dream-machine`)
- **Auth:** Clerk
- **Database:** Supabase (Postgres)
- **Payments:** Stripe (one-time credit packs)

## Project Structure

```
app/
  page.tsx                       # Landing page
  dashboard/page.tsx              # Generator dashboard (server component)
  sign-in/[[...sign-in]]/         # Clerk sign-in
  sign-up/[[...sign-up]]/         # Clerk sign-up
  api/
    generate-video/route.ts       # Core generation endpoint
    credits/checkout/route.ts     # Creates Stripe Checkout session
    webhooks/stripe/route.ts      # Grants credits on payment
components/
  Navbar.tsx, Hero.tsx, Gallery.tsx      # Landing page pieces
  GeneratorForm.tsx                       # Prompt + settings + generate flow
  GenerationSkeleton.tsx                  # Loading state
  VideoResult.tsx                         # Player + download/share/regenerate
  HistoryGrid.tsx, CreditBadge.tsx        # Dashboard pieces
lib/
  supabase.ts        # DB client + query helpers
  video-provider.ts  # Replicate adapter (start job + poll)
  utils.ts           # cn() classname helper
types/index.ts        # Shared TS types
supabase/schema.sql    # Table definitions + RLS
middleware.ts           # Clerk route protection
```

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Copy environment variables**
   ```bash
   cp .env.local.example .env.local
   ```
   Fill in each key (see table below).

3. **Set up Supabase**
   - Create a project at supabase.com
   - Run `supabase/schema.sql` in the SQL editor
   - Copy the project URL, anon key, and service role key into `.env.local`

4. **Set up Clerk**
   - Create an app at dashboard.clerk.com
   - Copy the publishable + secret keys into `.env.local`

5. **Set up Replicate**
   - Create an API token at replicate.com/account/api-tokens
   - Find the current version hash for `lucataco/luma-dream-machine` (or swap
     in `stability-ai/stable-video-diffusion`) and paste it into
     `lib/video-provider.ts`

6. **Set up Stripe**
   - Create a product/price for a "credit pack" in the Stripe Dashboard
   - Copy the secret key, publishable key, and price ID into `.env.local`
   - For local webhook testing: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`

7. **Run the app**
   ```bash
   npm run dev
   ```

## Environment Variables

| Variable | Purpose |
|---|---|
| `REPLICATE_API_TOKEN` | Auth for the Replicate text-to-video model |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` | Clerk authentication |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase client (browser-safe) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server-side admin access (never expose to client) |
| `DATABASE_URL` | Direct Postgres connection string (for migrations/ORMs if added later) |
| `STRIPE_SECRET_KEY` / `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe API access |
| `STRIPE_WEBHOOK_SECRET` | Verifies incoming Stripe webhook signatures |
| `STRIPE_CREDITS_PRICE_ID` | The Price object representing one credit pack |
| `NEXT_PUBLIC_APP_URL` | Used to build Stripe redirect URLs |

## Request Flow: Generating a Video

1. User fills out the prompt + settings in `GeneratorForm` and clicks Generate.
2. Client `POST`s to `/api/generate-video`.
3. Route handler: authenticates via Clerk → validates payload → deducts one
   credit → inserts a `queued` row in Supabase → calls `startGeneration()`
   (Replicate) → polls with `pollUntilDone()` → updates the row with the
   final status and video URL → returns the result to the client.
4. Client swaps the skeleton loader for `VideoResult`, offering download,
   copy-link, regenerate, and share actions.

## Notes on Production Hardening

- The generation route currently polls synchronously inside one request,
  which risks serverless timeouts on slow jobs. For production, switch to:
  returning the prediction id immediately, and either (a) client-side
  polling against a `GET /api/generate-video/[id]` route, or (b) a
  Replicate webhook that updates Supabase directly.
- Add per-user rate limiting on `/api/generate-video` to prevent abuse.
- The `videos` and `user_credits` tables currently use a permissive RLS
  policy suited for server-side (service role) access only — tighten this
  or migrate to Supabase Auth if you ever query these tables directly from
  the client with the anon key.
