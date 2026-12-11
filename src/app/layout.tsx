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
    startupImage: [
      { url: "/brand/splash-1290x2796.png", media: "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)" },
      { url: "/brand/splash-1179x2556.png", media: "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)" },
      { url: "/brand/splash-1170x2532.png", media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)" },
      { url: "/brand/splash-1125x2436.png", media: "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)" },
      { url: "/brand/splash-828x1792.png", media: "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2)" },
      { url: "/brand/splash-750x1334.png", media: "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)" },
      { url: "/brand/splash-640x1136.png", media: "(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2)" },
    ],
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
              "try{var t=localStorage.getItem('nl_theme')==='light';if(t){document.documentElement.dataset.theme='light'}var m=document.querySelector('meta[name=\"theme-color\"]');if(m){m.setAttribute('content',t?'#F4FAFD':'#031E29')}if(localStorage.getItem('nl_text_size')==='large'){document.documentElement.classList.add('nl-text-large')}}catch(e){}",
          }}
        />
        <IosViewportLock />
        {children}
      </body>
    </html>
  );
}
