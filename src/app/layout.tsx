import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, IBM_Plex_Mono, Inter, Inter_Tight, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--f-inter" });
const tight = Inter_Tight({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--f-tight" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--f-grotesk" });
const plex = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--f-plex" });
const barlow = Barlow_Condensed({ subsets: ["latin"], weight: ["800"], variable: "--f-barlow" });

export const metadata: Metadata = {
  title: "Handed",
  description: "Send a link. Dollars land instantly. Pay links with escrow on the Fiber Network (testnet demo).",
};

export const viewport: Viewport = {
  colorScheme: "dark light",
  viewportFit: "cover",
  themeColor: "#120E1A",
};

// Theme order (design handoff): ?theme=, then localStorage "handed-theme", then the system setting.
const themeScript = `(function(){try{var q=new URLSearchParams(location.search).get("theme");if(q==="light"||q==="dark")localStorage.setItem("handed-theme",q);var t=localStorage.getItem("handed-theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.setAttribute("data-theme",t)}catch(e){document.documentElement.setAttribute("data-theme","dark")}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${inter.variable} ${tight.variable} ${grotesk.variable} ${plex.variable} ${barlow.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
