"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

interface NavLinkProps {
  href: string;
  children: ReactNode;
}

/** A header link that tells screen readers (aria-current) and sighted users which page is open. */
export default function NavLink({ href, children }: NavLinkProps) {
  const isCurrent = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      className={`inline-flex min-h-[44px] items-center rounded-full px-3 text-sm hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pond ${
        isCurrent ? "font-medium text-ink" : "text-ink/80"
      }`}
    >
      {children}
    </Link>
  );
}
