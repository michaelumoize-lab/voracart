// lib/auth.ts

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/prisma";
import { admin, multiSession } from "better-auth/plugins";
import { sendEmail } from "@/lib/email";
import { nextCookies } from "better-auth/next-js";
import { waitUntil } from "@vercel/functions";

import { render } from "@react-email/render";
import { EmailVerificationEmail, ResetPasswordEmail } from "@/components/email";

const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET;
if (!BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET environment variable is required");
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  secret: BETTER_AUTH_SECRET,
  plugins: [
    nextCookies(),
    admin({ defaultRole: "buyer", adminRoles: ["admin"] }),
    multiSession(),
  ],
  trustedOrigins: ["http://localhost:3000", "https://voracart-sell.vercel.app"],

  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const settings = await prisma.systemSettings.findUnique({
            where: { id: 1 },
            select: { allowNewRegistrations: true },
          });
          if (settings && !settings.allowNewRegistrations) {
            throw new Error(
              "New user registrations are currently disabled by the administrator.",
            );
          }

          return {
            data: {
              ...user,
              role:
                user.role === "admin" || user.role === "seller"
                  ? user.role
                  : "buyer",
            },
          };
        },
      },
    },
  },

  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, url }) => {
      const html = await render(
        ResetPasswordEmail({
          url,
          email: user.email,
          appName: "VoraCart",
          expirationMinutes: 60,
          poweredBy: false,
        }),
      );

      const emailPromise = sendEmail({
        to: user.email,
        subject: "Reset your password",
        text: `Reset your password: ${url}`,
        html,
      });

      if (process.env.NODE_ENV === "production") {
        waitUntil(emailPromise);
      } else {
        await emailPromise;
      }
    },
  },
  emailVerification: {
    enabled: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({
      user,
      url,
    }: {
      user: { email: string };
      url: string;
    }) => {
      const html = await render(
        EmailVerificationEmail({
          url,
          email: user.email,
          appName: "VoraCart",
          expirationMinutes: 60,
          poweredBy: false,
        }),
      );

      const emailPromise = sendEmail({
        to: user.email,
        subject: "Verify your email address",
        text: `Verify your email: ${url}`,
        html,
      });

      if (process.env.NODE_ENV === "production") {
        waitUntil(emailPromise);
      } else {
        await emailPromise;
      }
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "buyer",
        input: false,
      },
    },
    deleteUser: {
      enabled: true,
      sendDeleteAccountVerification: async ({ user, url }) => {
        const emailPromise = sendEmail({
          to: user.email,
          subject: "Confirm account deletion",
          text: `Click the link to confirm deleting your account: ${url}`,
        });

        if (process.env.NODE_ENV === "production") {
          waitUntil(emailPromise);
        } else {
          await emailPromise;
        }
      },
    },
    changeEmail: {
      enabled: true,
      sendChangeEmailVerification: async ({
        newEmail,
        url,
      }: {
        newEmail: string;
        url: string;
      }) => {
        const emailPromise = sendEmail({
          to: newEmail,
          subject: "Verify your new email address",
          text: `Click the link to verify your new email: ${url}`,
        });

        if (process.env.NODE_ENV === "production") {
          waitUntil(emailPromise);
        } else {
          await emailPromise;
        }
      },
    },
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      mapProfileToUser: () => {
        return {
          role: "buyer",
        };
      },
    },
  },
  advanced: {
    disableErrorPage: true,
    defaultCookieAttributes: {
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
    },
    onAPIError: {
      disableErrorPage: true,
    },
  },
});

export type Auth = typeof auth;
