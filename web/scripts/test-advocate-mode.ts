/**
 * Manual test script for advocate mode
 * Run with: tsx scripts/test-advocate-mode.ts
 */

import type { AdvocateTurnRequest, AdvocateTurnResponse } from "../lib/cases/advocate-types";

const API_BASE = process.env.API_BASE || "http://localhost:3000";

async function testTurn(
  userMessage: string,
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>,
  currentFacts: AdvocateTurnRequest["currentFacts"],
  matterType?: string | null,
): Promise<AdvocateTurnResponse | null> {
  const request: AdvocateTurnRequest = {
    userMessage,
    conversationHistory,
    currentFacts,
    matterType,
  };

  try {
    const res = await fetch(`${API_BASE}/api/cases/turn`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (!res.ok) {
      console.error("Turn API error:", res.status, await res.text());
      return null;
    }

    return (await res.json()) as AdvocateTurnResponse;
  } catch (err) {
    console.error("Turn API failed:", err);
    return null;
  }
}

async function main() {
  console.log("🧪 Testing advocate mode: deposit dispute scenario\n");

  let history: Array<{ role: "user" | "assistant"; content: string }> = [];
  let facts = {};
  let matterType: string | null = null;

  // Turn 1: Initial story
  console.log("👤 User: £1,200 deposit, 12-month tenancy in Tunbridge Wells, moved out six weeks ago, never got a protection certificate");
  const turn1 = await testTurn(
    "£1,200 deposit, 12-month tenancy in Tunbridge Wells, moved out six weeks ago, never got a protection certificate",
    history,
    facts,
    matterType,
  );

  if (!turn1) {
    console.error("❌ Turn 1 failed");
    return;
  }

  console.log(`🤖 Shaman: ${turn1.reply}\n`);
  console.log(`📊 Facts: ${JSON.stringify(turn1.updatedFacts, null, 2)}\n`);
  console.log(`🎯 Confidence: ${turn1.confidence}`);
  console.log(`🔍 Should research: ${turn1.shouldResearch}`);
  console.log(`🤝 Should find help: ${turn1.shouldFindHelp}\n`);

  history.push({ role: "user", content: "£1,200 deposit, 12-month tenancy in Tunbridge Wells, moved out six weeks ago, never got a protection certificate" });
  history.push({ role: "assistant", content: turn1.reply });
  facts = turn1.updatedFacts;
  matterType = turn1.updatedFacts.matterType || "housing";

  // Turn 2: Follow-up response
  console.log("👤 User: Yes, it was an assured shorthold tenancy. The landlord kept saying he'd send it but never did. I moved out on October 15th and he's just ignoring my messages now.");
  const turn2 = await testTurn(
    "Yes, it was an assured shorthold tenancy. The landlord kept saying he'd send it but never did. I moved out on October 15th and he's just ignoring my messages now.",
    history,
    facts,
    matterType,
  );

  if (!turn2) {
    console.error("❌ Turn 2 failed");
    return;
  }

  console.log(`🤖 Shaman: ${turn2.reply}\n`);
  console.log(`📊 Facts: ${JSON.stringify(turn2.updatedFacts, null, 2)}\n`);
  console.log(`🎯 Confidence: ${turn2.confidence}`);
  console.log(`🔍 Should research: ${turn2.shouldResearch}`);
  console.log(`🤝 Should find help: ${turn2.shouldFindHelp}\n`);

  history.push({ role: "user", content: "Yes, it was an assured shorthold tenancy. The landlord kept saying he'd send it but never did. I moved out on October 15th and he's just ignoring my messages now." });
  history.push({ role: "assistant", content: turn2.reply });
  facts = turn2.updatedFacts;

  // Turn 3: More details
  console.log("👤 User: I have the tenancy agreement and photos of the property when I moved out. It was in perfect condition. No damage at all.");
  const turn3 = await testTurn(
    "I have the tenancy agreement and photos of the property when I moved out. It was in perfect condition. No damage at all.",
    history,
    facts,
    matterType,
  );

  if (!turn3) {
    console.error("❌ Turn 3 failed");
    return;
  }

  console.log(`🤖 Shaman: ${turn3.reply}\n`);
  console.log(`📊 Facts: ${JSON.stringify(turn3.updatedFacts, null, 2)}\n`);
  console.log(`🎯 Confidence: ${turn3.confidence}`);
  console.log(`🔍 Should research: ${turn3.shouldResearch}`);
  console.log(`🤝 Should find help: ${turn3.shouldFindHelp}\n`);

  console.log("✅ Test complete!");
}

main().catch(console.error);
