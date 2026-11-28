import Stripe from "stripe";
import { prisma } from "@autoapply/db";
import { route } from "@/lib/server";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "sk_test_placeholder");

export const POST = route(async ({ userId, req }) => {
  const plan = (await req.formData()).get("plan");
  const app = process.env.APP_URL ?? "http://localhost:3000";
  if (plan === "TEAM") return Response.redirect(`mailto:sales@autoapply.ai?subject=White-label`, 303);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  let customer = user.stripeCustomerId;
  if (!customer) {
    customer = (await stripe.customers.create({ email: user.email, metadata: { userId } })).id;
    await prisma.user.update({ where: { id: userId }, data: { stripeCustomerId: customer } });
  }
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: process.env.STRIPE_PRICE_PRO, quantity: 1 }],
    success_url: `${app}/billing?upgraded=1`,
    cancel_url: `${app}/billing`,
  });
  return Response.redirect(session.url!, 303);
});
