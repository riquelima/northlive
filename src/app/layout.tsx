import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import { IosViewportLock } from "@/components/north-live/IosViewportLock";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: "North Live · North Cleaning ATL",
  description:
    "Central ao vivo de agenda, cleaners, pagamentos e alertas da North Cleaning ATL.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "North Live",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0A2E3C",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={poppins.variable}>
      <body className="antialiased selection:bg-[#0EC0E0]/30">
        <IosViewportLock />
        {children}
      </body>
    </html>
  );
}
