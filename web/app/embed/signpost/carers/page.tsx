import type { Metadata } from "next";
import { CarersSignpostWidget } from "@/components/signpost/carers-signpost-widget";
import { carersHubPublic } from "@/lib/carers/visibility";

export const metadata: Metadata = {
  title: "Legal Shaman Carers Signpost Embed",
  description: "Free help embed for unpaid carers. Dorset Council routing supported.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<{ region?: string; location?: string }>;
};

export default async function EmbedCarersSignpostPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return (
    <CarersSignpostWidget
      initialRegion={params.region ?? null}
      initialLocation={params.location ?? null}
      hubPublic={carersHubPublic()}
    />
  );
}
