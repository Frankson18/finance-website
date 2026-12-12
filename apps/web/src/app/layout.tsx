import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { DM_Sans } from "next/font/google";
import { AuthProvider } from "@/lib/auth";
import { ThemeProvider } from "@/lib/appearance";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-dm-sans",
});

export const metadata: Metadata = {
  title: "Stash — Finanças pessoais",
  description:
    "Planilha de finanças para controlar entradas, saídas, diários, economias, cartões e o balanço futuro.",
};

export const viewport: Viewport = {
  themeColor: "#1d1f23",
  width: "device-width",
  initialScale: 1,
};

const themeScript = `(function(){try{var t=localStorage.getItem('stash.theme');var d=(t==='light'||t==='dark')?t:(t==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):'dark');document.documentElement.dataset.theme=d;}catch(e){document.documentElement.dataset.theme='dark';}})();`;

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Nonce gerado por requisição no middleware (CSP sem `unsafe-inline`).
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="pt-BR" className={dmSans.variable} suppressHydrationWarning>
      <body className="bg-bg font-sans text-ink antialiased">
        {/*
          O navegador apaga o valor do atributo `nonce` do DOM depois de
          parsear o HTML (mitigação de exfiltração de CSP), então o React
          encontra `nonce=""` na hidratação e avisaria de mismatch.
          `suppressHydrationWarning` silencia só esse elemento; o script
          continua sendo executado porque o nonce é validado no parse.
        */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themeScript }}
        />
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
