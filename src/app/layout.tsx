import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { IosViewportLock } from "@/components/north-live/IosViewportLock";
import "./globals.css";

const instrumentSans = localFont({
  src: "./fonts/instrument-sans.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-instrument-sans",
  display: "swap",
});

const wixMadefor = localFont({
  src: "./fonts/wix-madefor.woff2",
  weight: "600 800",
  style: "normal",
  variable: "--font-wix-madefor",
  display: "swap",
});

const splineMono = localFont({
  src: "./fonts/spline-mono.woff2",
  weight: "500 600",
  style: "normal",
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
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('nl_theme')==='light'){document.documentElement.dataset.theme='light'}}catch(e){}",
          }}
        />
        <IosViewportLock />
        {children}
      </body>
    </html>
  );
}
