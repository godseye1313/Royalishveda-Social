import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase";

export async function GET() {
  const supabase = createServerClient();
  const { data, error } = await supabase
    .from("competitors")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ competitors: data });
}

export async function POST(req: NextRequest) {
  const supabase = createServerClient();
  const body = await req.json();

  const { name, niche, instagram_handle, tiktok_handle, pinterest_handle,
          facebook_page_id, facebook_page_slug, youtube_channel,
          facebook_ads_library_url, notes } = body;

  if (!name?.trim()) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("competitors")
    .insert({
      name: name.trim(),
      niche: niche || "shilajit",
      active: true,
      instagram_handle: instagram_handle || null,
      tiktok_handle: tiktok_handle || null,
      pinterest_handle: pinterest_handle || null,
      facebook_page_id: facebook_page_id || null,
      facebook_page_slug: facebook_page_slug || null,
      youtube_channel: youtube_channel || null,
      facebook_ads_library_url: facebook_ads_library_url || null,
      notes: notes || null,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ competitor: data }, { status: 201 });
}
