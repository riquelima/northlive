import type { Metadata, Viewport } from "next";
import {
  Instrument_Sans,
  Spline_Sans_Mono,
  Wix_Madefor_Display,
} from "next/font/google";
import { IosViewportLock } from "@/components/north-live/IosViewportLock";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-instrument-sans",
  display: "swap",
});

const wixMadefor = Wix_Madefor_Display({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-wix-madefor",
  display: "swap",
});

const splineMono = Spline_Sans_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-spline-mono",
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
  themeColor: "#031E29",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${instrumentSans.variable} ${wixMadefor.variable} ${splineMono.variable}`}
    >
      <body className="antialiased selection:bg-[#0EC0E0]/30">
        <IosViewportLock />
        {children}
      </body>
    </html>
  );
}
