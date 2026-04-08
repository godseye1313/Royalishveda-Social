import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Sidebar from "@/components/layout/sidebar";

// Fetch pending approval count for sidebar badge
async function getPendingCount(): Promise<number> {
  try {
    const supabase = await createClient();
    const { count } = await supabase
      .from("approval_queue")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending");
    return count ?? 0;
  } catch {
    return 0;
  }
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Auth guard — middleware handles redirect but this is the server-side double-check
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const pendingCount = await getPendingCount();

  return (
    <div className="flex h-screen bg-brand-black overflow-hidden">
      <Sidebar pendingCount={pendingCount} />

      {/* Main content area */}
      <main className="flex-1 ml-56 flex flex-col min-w-0 overflow-hidden">
        {children}
      </main>
    </div>
  );
}
