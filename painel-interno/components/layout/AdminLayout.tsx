"use client";

import { useCallback, useState } from "react";
import FeedbackHost from "@/components/ui/feedback";
import AdminHeader from "./AdminHeader";
import AdminSidebar from "./AdminSidebar";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);

  return (
    <div className="min-h-dvh">
      <a
        href="#conteudo"
        className="btn btn-primary sr-only !fixed left-4 top-3 z-[60] focus:not-sr-only"
      >
        Pular para o conteúdo
      </a>
      <AdminSidebar open={menu} onClose={closeMenu} />
      <div className="lg:pl-[var(--side)]">
        <AdminHeader onMenu={() => setMenu(true)} />
        <main
          id="conteudo"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1640px] px-4 py-5 outline-none sm:px-6 sm:py-7 lg:px-8"
        >
          {children}
        </main>
      </div>
      <FeedbackHost />
    </div>
  );
}
