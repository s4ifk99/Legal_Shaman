"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useBookmarks } from "@/components/bookmarks/bookmarks-provider";
import { LegalShamanLogo } from "@/components/legal-shaman-logo";
import { cn } from "@/lib/utils";

const pillBase =
  "inline-flex h-9 items-center whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition";
const pillIdle =
  "border-white/40 bg-background/35 text-foreground/80 hover:border-primary/40 hover:text-foreground";
const pillActive = "border-primary bg-primary text-primary-foreground";

export function SimpleHeader() {
  const { user, openAuth, signOut } = useBookmarks();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const onAsk =
    pathname.startsWith("/ask-the-shaman") && !pathname.includes("/wiki");
  const onCase = pathname === "/my-case" || pathname.startsWith("/my-case/");
  const onMessages = pathname === "/messages" || pathname.startsWith("/messages/");
  const onAccount = pathname === "/account" || pathname.startsWith("/account/");
  const onBlog = pathname.startsWith("/blog");

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const navLinkClass = (active: boolean, extra?: string) =>
    cn(pillBase, active ? pillActive : pillIdle, extra);

  return (
    <header className="relative z-20 border-b border-white/25 bg-transparent backdrop-blur-[1px]">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3 py-2.5 sm:px-4 sm:py-3">
        <Link href="/" className="flex min-w-0 items-center" aria-label="Legal Shaman home">
          <LegalShamanLogo
            className="h-auto w-[min(11rem,42vw)] sm:w-[min(18rem,50vw)]"
            priority
          />
        </Link>

        {/* Desktop / tablet: full pill row */}
        <nav className="hidden items-center gap-2 md:flex" aria-label="Primary">
          <Link href="/ask-the-shaman" className={navLinkClass(onAsk)}>
            Ask the Shaman
          </Link>
          <Link href="/blog" className={navLinkClass(onBlog)}>
            Blog
          </Link>
          <Link href="/my-case" className={navLinkClass(onCase)}>
            Your case
          </Link>
          {!user ? (
            <button
              type="button"
              onClick={() => openAuth("case")}
              className="inline-flex h-9 items-center rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Account
            </button>
          ) : (
            <>
              <Link href="/messages" className={navLinkClass(onMessages)}>
                Messages
              </Link>
              <Link href="/account" className={navLinkClass(onAccount)}>
                Settings
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className={cn(pillBase, pillIdle)}
              >
                Log out
              </button>
            </>
          )}
        </nav>

        {/* Phone: hamburger only (Ask is already the active destination while chatting). */}
        <div className="flex items-center gap-2 md:hidden">
          {!onAsk ? (
            <Link
              href="/ask-the-shaman"
              className={navLinkClass(false, "max-w-[9.5rem] truncate px-2.5 text-xs")}
            >
              Ask
            </Link>
          ) : null}
          <button
            type="button"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            aria-controls="simple-header-mobile-nav"
            className={cn(pillBase, pillIdle, "px-2.5")}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <nav
          id="simple-header-mobile-nav"
          className="border-t border-white/20 bg-background/90 px-3 py-3 backdrop-blur-md md:hidden"
          aria-label="Mobile"
        >
          <div className="mx-auto grid max-w-5xl gap-2">
            <Link
              href="/ask-the-shaman"
              className={navLinkClass(onAsk, "w-full justify-center")}
              onClick={() => setMobileOpen(false)}
            >
              Ask the Shaman
            </Link>
            <Link
              href="/blog"
              className={navLinkClass(onBlog, "w-full justify-center")}
              onClick={() => setMobileOpen(false)}
            >
              Blog
            </Link>
            <Link
              href="/my-case"
              className={navLinkClass(onCase, "w-full justify-center")}
              onClick={() => setMobileOpen(false)}
            >
              Your case
            </Link>
            {!user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openAuth("case");
                }}
                className="inline-flex h-9 w-full items-center justify-center rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Account
              </button>
            ) : (
              <>
                <Link
                  href="/messages"
                  className={navLinkClass(onMessages, "w-full justify-center")}
                  onClick={() => setMobileOpen(false)}
                >
                  Messages
                </Link>
                <Link
                  href="/account"
                  className={navLinkClass(onAccount, "w-full justify-center")}
                  onClick={() => setMobileOpen(false)}
                >
                  Settings
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signOut();
                  }}
                  className={cn(pillBase, pillIdle, "w-full justify-center")}
                >
                  Log out
                </button>
              </>
            )}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
