import signpostingResources from "@/data/signposting-resources.json";
import advocateStub from "@/data/signposting-advocate.json";
import { mergeGuideResourcesIntoSignposting } from "@/lib/probono/signposting-merge";
import SignpostingView from "./signposting-view";

export const metadata = {
  title: "Signpost | Legal Shaman",
  description:
    "National signposting by area of law — housing, family, work, debt, immigration, and courts. Wiki guides plus Citizens Advice, Shelter, legal aid, pro bono clinics, and Wales and Scotland services.",
};

export default function SignpostingPage() {
  const sections = mergeGuideResourcesIntoSignposting(signpostingResources.sections);
  return (
    <SignpostingView
      sections={sections}
      advocateResources={advocateStub.resources ?? []}
      variant="page"
    />
  );
}
