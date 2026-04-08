import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import PlatformAssetsGrid from "@/components/dashboard/platform-assets";
import type { PlatformAsset } from "@/components/dashboard/platform-assets";

export const revalidate = 30;

async function getAssets(): Promise<PlatformAsset[]> {
  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase as any)
    .from("assets")
    .select("id, platform, asset_type, storage_url, approval_status, created_at, content_briefs(checkpoint_state)")
    .eq("platform", "instagram")
    .order("created_at", { ascending: false })
    .limit(40);
  return (data ?? []) as PlatformAsset[];
}

export default async function InstagramPage() {
  const assets = await getAssets();
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Instagram" subtitle="Reels, carousels, and static posts" />
      <PlatformAssetsGrid assets={assets} platform="Instagram" />
    </div>
  );
}
