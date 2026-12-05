import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthProvider } from "../context/auth-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "Employee Attendance & Workforce Management",
  description: "Employee attendance and workforce management system"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
