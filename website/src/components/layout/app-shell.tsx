"use client";

import * as React from "react";
import { cn } from "@/lib/utils/cn";
import { syncTabs } from "@/lib/stores/sync-tabs";
import { Header } from "./header";
import { Sidebar } from "./sidebar";
import { Footer } from "./footer";
import { KeyboardShortcuts } from "./keyboard-shortcuts";

export function AppShell({ children }: { children: React.ReactNode }) {
  React.useEffect(syncTabs, []);
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const closeMenu = React.useCallback(() => setSidebarOpen(false), []);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);

  return (
    <div className="relative flex min-h-screen flex-col">
      <Header menuOpen={sidebarOpen} onMenuClick={() => setSidebarOpen(true)} />
      <div className="flex flex-1">
        <Sidebar
          open={sidebarOpen}
          onClose={closeMenu}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        />
        <main
          inert={sidebarOpen}
          id="main-content"
          tabIndex={-1}
          className={cn(
            "min-w-0 flex-1 transition-all duration-300 outline-none",
            sidebarCollapsed ? "lg:pl-16" : "lg:pl-56"
          )}
        >
          <div className="container mx-auto px-4 py-6 lg:px-8">
            {children}
          </div>
          <Footer />
        </main>
      </div>
      <KeyboardShortcuts />
    </div>
  );
}
