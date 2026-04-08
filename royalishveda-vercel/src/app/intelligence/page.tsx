"use client";

import WarRoomLayout from "@/components/WarRoomLayout";

type CompetitorProfile = {
  name: string;
  platforms: { platform: string; followers: string }[];
  website?: string;
  description: string;
  positioning: string;
};

type OpportunityCard = {
  emoji: string;
  title: string;
  description: string;
};

const COMPETITORS: CompetitorProfile[] = [
  {
    name: "BetterAlt USA",
    platforms: [
      { platform: "Instagram", followers: "12.1K" },
      { platform: "TikTok", followers: "115.4K" },
    ],
    description: "Modern Ayurveda, retail-distributed",
    positioning: "Primary US competitor",
  },
  {
    name: "@get_shilajit",
    platforms: [
      { platform: "TikTok", followers: "305K" },
    ],
    website: "usepureshilajit.com",
    description: "Spanish/LATAM market focus",
    positioning: "Regional leader",
  },
  {
    name: "@purelybest_shilajit",
    platforms: [
      { platform: "TikTok", followers: "105.8K" },
    ],
    website: "purelybest.com",
    description: "Pakistani brand",
    positioning: "South Asian specialist",
  },
  {
    name: "@pureshilajites",
    platforms: [
      { platform: "TikTok", followers: "123.2K" },
    ],
    description: "Spanish market",
    positioning: "European presence",
  },
];

const OPPORTUNITIES: OpportunityCard[] = [
  {
    emoji: "🏭",
    title: "Manufacturing Proof Gap",
    description: "No competitor shows their facility. Run factory footage as organic + paid content.",
  },
  {
    emoji: "🛡️",
    title: "Defend the Resin Format",
    description: "MuscleMax is running 'sticky bitter resin → upgrade to gummies' ads. Counter with purity proof.",
  },
  {
    emoji: "📱",
    title: "TikTok US English Lane is Open",
    description: "BetterAlt (115K) is the only US English shilajit account. Compete directly.",
  },
  {
    emoji: "🧠",
    title: "Cortisol/Stress Angle Peaking",
    description: "Running in paid TikTok + Meta since Jan 2026. Create a 3-part series now.",
  },
];

function CompetitorCard({ competitor }: { competitor: CompetitorProfile }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-5 shadow-sm">
      <h3 className="text-lg font-bold text-gray-100 mb-3">{competitor.name}</h3>
      <div className="space-y-2 mb-4">
        {competitor.platforms.map((p) => (
          <div key={p.platform} className="flex items-center justify-between text-sm">
            <span className="text-gray-400">{p.platform}</span>
            <span className="font-semibold text-amber-400">{p.followers}</span>
          </div>
        ))}
      </div>
      {competitor.website && (
        <p className="text-xs text-amber-400 mb-3">🔗 {competitor.website}</p>
      )}
      <p className="text-sm text-gray-300 mb-2">{competitor.description}</p>
      <div className="mt-3 pt-3 border-t border-gray-800">
        <p className="text-xs text-gray-500">{competitor.positioning}</p>
      </div>
    </div>
  );
}

function OpportunityItem({ item }: { item: OpportunityCard }) {
  return (
    <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-5 shadow-sm hover:border-amber-400/50 transition-colors">
      <div className="flex gap-3 items-start">
        <span className="text-2xl">{item.emoji}</span>
        <div>
          <h4 className="font-bold text-amber-300 mb-1">{item.title}</h4>
          <p className="text-sm text-gray-300">{item.description}</p>
        </div>
      </div>
    </div>
  );
}

export default function IntelligencePage() {
  return (
    <WarRoomLayout>
      <div className="min-h-screen bg-gray-950 text-gray-100">
        <main className="mx-auto max-w-7xl px-6 py-8 space-y-8">
          {/* Page Header */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <h1 className="text-3xl font-bold">🔬 Intelligence</h1>
            </div>
            <p className="text-gray-400">
              Competitor Signals · Meta Ads · Market Opportunities
            </p>
            <div className="mt-3 inline-block text-xs bg-gray-800 text-gray-400 px-3 py-1 rounded-full">
              Last Updated: Mar 26, 2026
            </div>
          </div>

          {/* Competitor Profiles */}
          <section className="space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500">
              Competitor Profiles
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {COMPETITORS.map((competitor) => (
                <CompetitorCard key={competitor.name} competitor={competitor} />
              ))}
            </div>
          </section>

          {/* Meta Ads Intelligence */}
          <section className="space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500">
              Meta Ads Intelligence
            </h2>
            <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 shadow-sm">
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">
                    Active Campaigns
                  </p>
                  <p className="text-3xl font-bold text-amber-400">~7,700</p>
                  <p className="text-sm text-gray-400 mt-1">Shilajit ads in Meta Ads Library (March 2026)</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">
                    Top Spenders
                  </p>
                  <ul className="space-y-2 text-sm">
                    <li className="text-gray-300">
                      <span className="font-semibold">MuscleMax</span> — T-levels/bundles
                    </li>
                    <li className="text-gray-300">
                      <span className="font-semibold">UltimaPeak</span> — Gummies
                    </li>
                    <li className="text-gray-300">
                      <span className="font-semibold">Life Cykel</span> — Sourcing story
                    </li>
                    <li className="text-gray-300">
                      <span className="font-semibold">Dr. Simone Ashford PhD</span> — Doctor UGC
                    </li>
                  </ul>
                </div>
              </div>
              <div className="mt-6 pt-6 border-t border-gray-800">
                <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">
                  Key Hook Patterns
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Resin → Gummies",
                    "T-Level Boost",
                    "Doctor UGC",
                    "Origin Story",
                    "Bundle Stack",
                  ].map((tag) => (
                    <span
                      key={tag}
                      className="text-xs bg-amber-400/10 text-amber-300 px-3 py-1 rounded-full border border-amber-400/30"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* RoyalishVeda Opportunities */}
          <section className="space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500">
              RoyalishVeda Opportunity Cards
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {OPPORTUNITIES.map((item) => (
                <OpportunityItem key={item.title} item={item} />
              ))}
            </div>
          </section>
        </main>
      </div>
    </WarRoomLayout>
  );
}
