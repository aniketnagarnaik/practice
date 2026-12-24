import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Interview whiteboard",
  description: "System design mock interview board with notes and a 45-minute timer.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
