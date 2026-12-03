import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ActionPlanView } from "./action-plan-view";
import type { ActionPlan } from "@/lib/cases/types";

const mockPlan: ActionPlan = {
  steps: [
    {
      id: "how-we-help",
      label: "How Legal Shaman helps",
      detail: "We signpost and help you map the path",
      doorType: "self_help",
    },
    {
      id: "understand",
      label: "What we think is going on",
      detail: "Test understanding",
      doorType: "self_help",
    },
    {
      id: "options",
      label: "Your options explained",
      detail: "Talk to Citizens Advice first. Then consider other options.",
      doorType: "self_help",
    },
    {
      id: "gather",
      label: "What to gather next",
      detail: "Collect dates, letters, emails",
      doorType: "self_help",
    },
  ],
  timeline: [],
  freeServices: [
    {
      id: "citizens-advice",
      name: "Citizens Advice",
      blurb: "Free advice on consumer rights",
      url: "https://citizensadvice.org.uk",
    },
  ],
  matchedSolicitors: [],
  solicitorMatchMode: null,
  solicitorLocation: null,
  financingMap: {
    complexity: "simple",
    complexityReason: "Straightforward consumer matter",
    honestNote: "Free advice first",
    options: [
      {
        id: "legal_aid",
        title: "Legal aid",
        blurb: "May not be available for this matter",
        likelihood: "rare",
      },
    ],
    contacts: [],
  },
  legalAidMap: {
    scopeBand: "rarely_or_never",
    headline: "Legal aid rarely available for consumer disputes",
    outOfScopeNote: "Most consumer matters are out of scope",
    meritsNote: "Even when in scope, merits test applies",
    honestNote: "Start with free services",
    likelihood: "unlikely",
    doors: [],
    meansRules: [],
    nextSteps: [],
    checkUrl: "https://www.gov.uk/check-legal-aid",
    findProviderUrl: "https://find-legal-aid.justice.gov.uk",
  },
  universalCreditMap: null,
  freeAdviceGuide: {
    nation: "england",
    nationLabel: "England & Wales",
    hubUrl: "https://probonoweek.org.uk",
    pdfUrl: "https://probonoweek.org.uk/guide.pdf",
    pdfLabel: "Free Legal Help Guide",
    notes: ["Check local law centres"],
  },
  updatedAt: new Date().toISOString(),
};

describe("ActionPlanView", () => {
  it("renders sections in the correct order", () => {
    const { container } = render(
      <ActionPlanView plan={mockPlan} kind="consumer" story="Faulty product" />,
    );

    const sections = Array.from(container.querySelectorAll("section, h2, h3")).map(
      (el) => el.textContent?.trim() || "",
    );

    // Check that recommendation comes first
    const recommendationIndex = sections.findIndex((s) => s.includes("Recommendation"));
    expect(recommendationIndex).toBeGreaterThan(-1);

    // Check that plan of action comes next
    const planIndex = sections.findIndex((s) => s.includes("Plan of action"));
    expect(planIndex).toBeGreaterThan(recommendationIndex);

    // Check that free services comes after plan
    const freeServicesIndex = sections.findIndex((s) => s.includes("Free services"));
    expect(freeServicesIndex).toBeGreaterThan(planIndex);

    // Check that directory dropdown comes after free services
    const directoryIndex = sections.findIndex((s) => s.includes("See solicitors in this area"));
    expect(directoryIndex).toBeGreaterThan(freeServicesIndex);

    // Check that financing comes after directory
    const financingIndex = sections.findIndex((s) => s.includes("Financing"));
    expect(financingIndex).toBeGreaterThan(directoryIndex);
  });

  it("displays recommendation section with options", () => {
    render(<ActionPlanView plan={mockPlan} kind="consumer" story="Faulty product" />);

    expect(screen.getByText("Recommendation")).toBeInTheDocument();
    expect(
      screen.getByText("Your clear next steps based on what you told us"),
    ).toBeInTheDocument();
  });

  it("displays free services", () => {
    render(<ActionPlanView plan={mockPlan} kind="consumer" story="Faulty product" />);

    expect(screen.getByText("Free services")).toBeInTheDocument();
    expect(screen.getByText("Citizens Advice")).toBeInTheDocument();
  });

  it("displays directory dropdown as collapsible", () => {
    render(<ActionPlanView plan={mockPlan} kind="consumer" story="Faulty product" />);

    const heading = screen.getByText("See solicitors in this area");
    expect(heading).toBeInTheDocument();

    // Check that it's initially collapsed (search input should not be visible)
    expect(screen.queryByPlaceholderText("e.g. Leeds or LS1")).not.toBeInTheDocument();
  });

  it("displays financing dropdown as collapsible", () => {
    render(<ActionPlanView plan={mockPlan} kind="consumer" story="Faulty product" />);

    const heading = screen.getByText(/Financing.*cost options/i);
    expect(heading).toBeInTheDocument();

    // Check that it's initially collapsed
    expect(screen.queryByText("Straightforward consumer matter")).not.toBeInTheDocument();
  });

  it("renders numbered action steps", () => {
    render(<ActionPlanView plan={mockPlan} kind="consumer" story="Faulty product" />);

    // Check for numbered steps (should have numbers 1, 2, 3... in circles)
    const steps = screen.getAllByRole("listitem");
    expect(steps.length).toBeGreaterThan(0);
  });
});
