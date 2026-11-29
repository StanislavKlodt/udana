import type { Metadata } from "next";
import "./globals.css";
import "./udana-brand.css";
import "./asana-theme.css";
import "./task-card.css";
import "./member-profile.css";
import "./work/work-audit.css";
import "./work/knowledge.css";
import "./work/project-create.css";
import "./work/project-template.css";
import "./work/project-forms.css";
import "./work/project-automations.css";

export const metadata: Metadata = {
  title: "Udana — задачи команды",
  description: "Проекты, задачи и обсуждения вашей команды.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/brand/udana-icon.svg",
    shortcut: "/brand/udana-icon.svg",
    apple: "/brand/udana-apple-180.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" className="dark">
      <body className="antialiased">{children}</body>
    </html>
  );
}
