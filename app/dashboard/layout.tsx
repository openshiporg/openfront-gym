import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";
import { getClubName } from "@/features/dashboard/lib/clubName";

export async function generateMetadata(): Promise<Metadata> {
  const club = await getClubName();
  return {
    title: club ? `${club} · Staff` : "Staff · Openfront Gym",
    description: club ? `Staff dashboard for ${club}` : "Staff dashboard",
  };
}

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
      <Toaster />
    </ThemeProvider>
  );
}
