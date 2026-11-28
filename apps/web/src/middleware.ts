export { auth as middleware } from "@/auth";

// Protect the app shell; public: landing, login, auth callbacks, health.
export const config = {
  matcher: ["/dashboard/:path*", "/resumes/:path*", "/search/:path*", "/applications/:path*", "/settings/:path*", "/billing/:path*"],
};
