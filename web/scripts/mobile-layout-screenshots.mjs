/**
 * Capture mobile screenshots for Ask the Shaman (mid-chat + results) and other pages.
 * Usage: node scripts/mobile-layout-screenshots.mjs before|after
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const label = process.argv[2] || "shot";
const base = process.env.SHOT_BASE || "http://127.0.0.1:3000";
const outDir = process.env.SHOT_OUT || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });

const mockUser = {
  id: "shot-user-1",
  name: "Saif",
  email: "saif@example.com",
  emailVerified: true,
  plan: "free",
  privacyConsented: true,
};

const messages = [
  {
    id: "m1",
    role: "shaman",
    text: "Tell me what happened in a sentence or two. I will give you a practical checklist and free services straight away, then we can narrow it down together.",
  },
  {
    id: "m2",
    role: "you",
    text: "how do i find out if it's part of the tennancy",
  },
  {
    id: "m3",
    role: "shaman",
    text: "Check your tenancy agreement for appliances. Social landlords often have repair duties for fittings that came with the home. If the washing machine was supplied as part of the tenancy, the landlord may need to repair or replace it.",
    sources: [
      {
        title: "Complaints about disrepair in social housing",
        url: "https://www.gov.uk/example-disrepair",
      },
      {
        title: "To Repair Scheme Guide For Social Housing Tenants",
        url: "https://www.gov.uk/example-repair-scheme",
      },
    ],
  },
];

const caseFacts = {
  goal: "Clarify if landlord must supply washing machine.",
  matterType: "housing",
  location: "England",
};

const actionPlan = {
  updatedAt: new Date().toISOString(),
  nation: "england",
  steps: [
    {
      id: "s1",
      label: "Read your tenancy agreement",
      detail: "Look for clauses about appliances and landlord repair duties.",
      doorType: "self_help",
    },
    {
      id: "s2",
      label: "Write to your landlord",
      detail: "Ask in writing whether the washing machine is part of the tenancy and request repair if it is.",
      doorType: "self_help",
    },
  ],
  freeServices: [
    {
      id: "citizens-advice",
      name: "Citizens Advice",
      blurb: "Free advice on housing repairs and tenancy rights.",
      url: "https://www.citizensadvice.org.uk/",
    },
    {
      id: "shelter",
      name: "Shelter",
      blurb: "Housing charity with advice for tenants.",
      url: "https://england.shelter.org.uk/",
    },
  ],
};

function flowPayload({ withPlan }) {
  return {
    caseId: "shot-case-1",
    savedAt: new Date().toISOString(),
    state: {
      chatId: "shot-chat-1",
      phase: withPlan ? "done" : "collect_story",
      messages,
      answers: { caseFacts, disputeKind: "housing" },
      disputeKind: "housing",
      disputeQIndex: 0,
      legalAidQIndex: 0,
      ucRightsQIndex: 0,
      fundingKnowledge: null,
      fundingPreference: null,
      fundingNotes: "",
      title: "Washing machine tenancy",
      summary:
        "Tenant asking whether a washing machine must be supplied or repaired by the landlord.",
      actionPlan: withPlan ? actionPlan : null,
      optionsExplanation: null,
      inputHint: "Tell me what happened",
    },
  };
}

const viewports = [
  { name: "390x844", width: 390, height: 844 },
  { name: "375x812", width: 375, height: 812 },
];

async function mockApis(page) {
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: mockUser }),
    });
  });
  await page.route("**/api/bookmarks**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ bookmarks: [] }),
    });
  });
  await page.route("**/api/chats**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ chats: [] }),
    });
  });
  await page.route("**/api/account/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ autoDeleteWeekly: false }),
    });
  });
  await page.route("**/api/cases/mine**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ case: null, bookmarks: [] }),
    });
  });
}

async function openAsk(page, withPlan) {
  await page.addInitScript(
    ({ key, payload }) => {
      try {
        localStorage.setItem(key, JSON.stringify(payload));
      } catch {
        /* ignore */
      }
    },
    { key: "ls_v3_flow_resume", payload: flowPayload({ withPlan }) },
  );
  await page.goto(`${base}/ask-the-shaman`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(2500);
  await page.keyboard.press("Escape").catch(() => {});
  // Hide Next.js dev overlay so screenshots show the product UI only.
  await page.addStyleTag({
    content:
      "nextjs-portal, [data-nextjs-dialog-overlay], [data-next-badge-root] { display: none !important; }",
  }).catch(() => {});
}

async function shot(page, fileBase) {
  const file = path.join(outDir, `${fileBase}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM || "/usr/local/bin/google-chrome",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    const page = await context.newPage();
    await mockApis(page);

    // Mid-conversation: messages + input only
    await openAsk(page, false);
    await shot(page, `${label}-ask-midchat-${vp.name}`);

    // Results at end: plan + sources + who can help
    await context.close();
    const context2 = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    const page2 = await context2.newPage();
    await mockApis(page2);
    await openAsk(page2, true);
    // Scroll results into view if needed
    await page2.evaluate(() => {
      const el = document.querySelector("h3, h4, p");
      const results = Array.from(document.querySelectorAll("p, h3")).find((n) =>
        /Your results|Who can help|checklist/i.test(n.textContent || ""),
      );
      results?.scrollIntoView({ block: "center" });
    });
    await page2.waitForTimeout(800);
    await shot(page2, `${label}-ask-results-${vp.name}`);

    // Other main pages
    await page2.goto(`${base}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page2.waitForTimeout(1200);
    await shot(page2, `${label}-landing-${vp.name}`);

    await page2.goto(`${base}/my-case`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page2.waitForTimeout(1200);
    await shot(page2, `${label}-my-case-${vp.name}`);

    await page2.goto(`${base}/account`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page2.waitForTimeout(1200);
    await shot(page2, `${label}-account-${vp.name}`);

    await page2.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page2.waitForTimeout(1200);
    await page2.keyboard.press("Escape").catch(() => {});
    await shot(page2, `${label}-login-${vp.name}`);

    await context2.close();
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
