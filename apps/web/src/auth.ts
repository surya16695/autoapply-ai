import NextAuth, { type DefaultSession } from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import LinkedIn from "next-auth/providers/linkedin";
import Credentials from "next-auth/providers/credentials";
import { verify } from "@node-rs/argon2";
import { z } from "zod";
import { prisma } from "@autoapply/db";
import { rateLimit } from "@/lib/rate-limit";

declare module "next-auth" {
  interface Session {
    user: { id: string; role: "USER" | "SUPPORT" | "ADMIN"; tenantId: string } & DefaultSession["user"];
  }
}

const credentialsSchema = z.object({ email: z.string().email(), password: z.string().min(8).max(200) });

/**
 * Auth.js v5. JWT sessions (stateless, edge-friendly) signed with AUTH_SECRET.
 * Sign-in with Google, Microsoft, LinkedIn (OpenID Connect) or email + password (argon2id).
 * NOTE: "Sign in with LinkedIn" is identity only (openid profile email); it grants no
 * permission to act on the user's LinkedIn account and we never request such scopes.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma) as never,
  session: { strategy: "jwt", maxAge: 7 * 24 * 3600 },
  pages: { signIn: "/login" },
  providers: [
    Google({ allowDangerousEmailAccountLinking: false }),
    MicrosoftEntraID({}),
    LinkedIn({}),
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, req) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const ip = req?.headers?.get?.("x-forwarded-for") ?? "unknown";
        if (!(await rateLimit(`login:${ip}`, 10, 900)) || !(await rateLimit(`login:${parsed.data.email}`, 5, 900))) return null;
        const user = await prisma.user.findFirst({ where: { email: parsed.data.email, deletedAt: null } });
        if (!user?.passwordHash) return null;
        const ok = await verify(user.passwordHash, parsed.data.password);
        return ok ? { id: user.id, email: user.email, name: user.name } : null;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
        token.uid = u.id;
        token.role = u.role;
        token.tenantId = u.tenantId;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.uid as string;
      session.user.role = token.role as "USER";
      session.user.tenantId = token.tenantId as string;
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      if (user.id) await prisma.auditLog.create({ data: { userId: user.id, actor: `user:${user.id}`, action: "auth.sign_in" } });
    },
  },
});
