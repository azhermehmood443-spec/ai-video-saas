import { authMiddleware } from "@clerk/nextjs";

// Public routes don't require sign-in; everything else (including the
// dashboard and API routes) requires an authenticated Clerk session.
export default authMiddleware({
  publicRoutes: ["/", "/api/webhooks/stripe"],
});

export const config = {
  matcher: ["/((?!.+\\.[\\w]+$|_next).*)", "/", "/(api|trpc)(.*)"],
};
