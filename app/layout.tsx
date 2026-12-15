import "./globals.css";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { ToastProvider } from "@/components/client";
import { getUser } from "@/lib/auth";
import { parseTheme, themeCookie } from "@/lib/theme";

export const metadata = { title: "Instawork Recruit", description: "Recruitment lead management platform" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await getUser();
  const theme = user ? parseTheme((await cookies()).get(themeCookie(user.id))?.value) : null;
  return (
    <html lang="en" data-mode={theme?.mode} data-accent={theme?.accent} suppressHydrationWarning>
      <body><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
