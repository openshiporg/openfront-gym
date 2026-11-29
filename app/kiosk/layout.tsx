import { ThemeProvider } from "next-themes";

/** The kiosk follows the device's light or dark setting, like the rest of the member side. */
export default function KioskLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}
