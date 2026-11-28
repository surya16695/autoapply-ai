import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { Button, Card, Input, Label } from "@/components/ui";
import { currentTenant } from "@/lib/tenant";
import { registerUser } from "./actions";

export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ mode?: string; error?: string }> }) {
  const { mode, error } = await searchParams;
  const signup = mode === "signup";
  const t = await currentTenant();

  async function oauth(formData: FormData) {
    "use server";
    await signIn(String(formData.get("provider")), { redirectTo: "/dashboard" });
  }
  async function credentials(formData: FormData) {
    "use server";
    try {
      if (formData.get("signup")) await registerUser(formData);
      await signIn("credentials", { email: formData.get("email"), password: formData.get("password"), redirectTo: "/dashboard" });
    } catch (e) {
      if (e instanceof AuthError) redirect(`/login?error=invalid${signup ? "&mode=signup" : ""}`);
      if (e instanceof Error && e.message.startsWith("signup:")) redirect(`/login?mode=signup&error=${encodeURIComponent(e.message.slice(7))}`);
      throw e;
    }
  }

  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4">
      <Card className="w-full max-w-sm">
        <h1 className="text-lg font-semibold">{signup ? `Create your ${t.brandingResolved.productName} account` : "Welcome back"}</h1>
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-danger/10 p-2 text-sm text-danger">
            {error === "invalid" ? "Email or password is incorrect." : error}
          </p>
        )}
        <form action={oauth} className="mt-5 grid gap-2">
          {[
            ["google", "Continue with Google"],
            ["microsoft-entra-id", "Continue with Microsoft"],
            ["linkedin", "Continue with LinkedIn"],
          ].map(([id, label]) => (
            <Button key={id} name="provider" value={id} variant="outline" type="submit">{label}</Button>
          ))}
        </form>
        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
        <form action={credentials} className="grid gap-3">
          {signup && (
            <div className="grid gap-1.5"><Label htmlFor="name">Full name</Label><Input id="name" name="name" autoComplete="name" required /></div>
          )}
          <div className="grid gap-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" autoComplete="email" required /></div>
          <div className="grid gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" minLength={signup ? 12 : 8} autoComplete={signup ? "new-password" : "current-password"} required />
          </div>
          {signup && (
            <label className="flex items-start gap-2 text-xs text-muted-foreground">
              <input type="checkbox" name="consent" required className="mt-0.5" />
              <span>I agree to the Terms and Privacy Policy and consent to AI processing of my resume to find and prepare job applications.</span>
            </label>
          )}
          {signup && <input type="hidden" name="signup" value="1" />}
          <Button type="submit">{signup ? "Create account" : "Sign in"}</Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {signup ? <>Have an account? <a className="text-primary" href="/login">Sign in</a></> : <>New here? <a className="text-primary" href="/login?mode=signup">Create an account</a></>}
        </p>
      </Card>
    </main>
  );
}
