import { prisma } from "@autoapply/db";
import { stripe, type Stripe } from "@/lib/stripe";

/** Stripe webhook: signature-verified; idempotent via plan upsert. */
export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  let event: Stripe.Event;
  try {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return new Response("webhook not configured", { status: 503 });
    event = stripe().webhooks.constructEvent(await req.text(), sig ?? "", secret);
  } catch {
    return new Response("bad signature", { status: 400 });
  }
  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.created" || event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    const active = sub.status === "active" || sub.status === "trialing";
    await prisma.user.updateMany({ where: { stripeCustomerId: String(sub.customer) }, data: { plan: active ? "PRO" : "FREE" } });
  }
  return Response.json({ received: true });
}
