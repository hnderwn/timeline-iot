import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OpenTimeline — Project Timeline & Gantt Workspace",
  description:
    "Manajemen proyek dan timeline Gantt interaktif bergaya OpenProject untuk tim internal.",
};

/**
 * @description Root layout aplikasi dengan konfigurasi font Geist dan light theme bersih
 * @param {LayoutProps<"/">} props - Children route
 * @returns {JSX.Element} HTML root shell
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
