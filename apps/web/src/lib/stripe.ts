import "server-only";
import Stripe from "stripe";

let client: Stripe | undefined;

/** Lazily constructed so builds and pages that don't bill work without Stripe configured. */
export function stripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
    client = new Stripe(key);
  }
  return client;
}

export type { Stripe };
