import type { Metadata } from "next";
import { MessagesClient } from "./messages-client";
import { SimpleHeader } from "@/components/v3/simple-header";
import { SimpleFooter } from "@/components/v3/simple-footer";
import { isV3SimpleShellEnabled } from "@/lib/v3/feature";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";

export const metadata: Metadata = {
  title: "Messages",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function MessagesPage() {
  const simple = isV3SimpleShellEnabled();
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {simple ? <SimpleHeader /> : <Header />}
      <div className="flex flex-1 flex-col">
        <MessagesClient />
      </div>
      {simple ? <SimpleFooter /> : <Footer />}
    </div>
  );
}
