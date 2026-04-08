"use client";

import Sidebar from "./Sidebar";

export default function WarRoomLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-gray-950">
      <Sidebar />
      <div className="flex-1 ml-56 overflow-auto">
        {children}
      </div>
    </div>
  );
}
