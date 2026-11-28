import type { Metadata, Viewport } from "next";
import "./globals.css";
import { currentTenant } from "@/lib/tenant";

export async function generateMetadata(): Promise<Metadata> {
  const t = await currentTenant();
  return {
    title: { default: t.brandingResolved.productName, template: `%s · ${t.brandingResolved.productName}` },
    description: "Upload one resume. Get matched and apply to the right jobs automatically.",
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const t = await currentTenant();
  const style = t.brandingResolved.primary ? ({ "--brand-primary": t.brandingResolved.primary } as React.CSSProperties) : undefined;
  return (
    <html lang="en" style={style}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
