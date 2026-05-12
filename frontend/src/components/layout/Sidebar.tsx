"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  AlertTriangle,
  Bell,
  Network,
  Eye,
  Gauge,
  Radio,
  Activity,
  Upload,
  MessageSquare,
  Rss,
  Shield,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Settings,
  FlaskConical,
  Zap,
  Database,
  ScrollText,
  Workflow,
  Inbox,
  History,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";

type IconType = typeof LayoutDashboard;

type NavChild = { name: string; href: string; icon: IconType };

type NavItem = {
  name: string;
  icon: IconType;
  href?: string;       // omit for pure section headers (Signals, Risk Categorization)
  children?: NavChild[];
};

const navigation: NavItem[] = [
  {
    name: "Signals",
    icon: Database,
    children: [
      { name: "Sources", href: "/sources", icon: Rss },
      { name: "Feeds", href: "/feeds", icon: Radio },
      { name: "Risk Processing", href: "/risk-processing", icon: Activity },
      { name: "Upload", href: "/upload", icon: Upload },
    ],
  },
  {
    name: "Risk Categorization",
    icon: ShieldAlert,
    children: [
      { name: "Risks", href: "/risks", icon: AlertTriangle },
      // Surfaced for the Phase-1 severity-rubric HITL workflow:
      // analysts review pending_review items on /alerts.
      { name: "Alerts & Review", href: "/alerts", icon: Bell },
      // { name: "Watchlist", href: "/watchlist", icon: Eye },
      // Unified KPI + KRI monitor — consolidates the retired /retail-kpi
      // page and /risk-appetite into a single 2-level view.
      { name: "Risk Appetite", href: "/risk-appetite", icon: Gauge },
    ],
  },
  { name: "Risk Summary", href: "/risk-summary", icon: LayoutDashboard },
  // Risk Briefing parent was retired — its two sub-pages now sit at the top
  // level for a flatter, faster nav. Routes are unchanged so external links
  // (dashboard widgets, bookmarks) continue to resolve via the redirect at
  // /risk-briefing/page.tsx.
  { name: "Recent Trends", href: "/risk-briefing/recent-trends", icon: TrendingUp },
  { name: "Clustering for Risk", href: "/risk-briefing/clustering", icon: Shield },
  {
    name: "Scenarios",
    href: "/scenarios",
    icon: FlaskConical,
    children: [
      { name: "Macro Shock", href: "/scenarios/macro", icon: Zap },
      { name: "Past Scenario Runs", href: "/scenarios/runs", icon: History },
    ],
  },
  { name: "Graphs", href: "/graphs", icon: Network },
  { name: "Copilot", href: "/copilot", icon: MessageSquare },
  {
    name: "Governance",
    icon: ScrollText,
    children: [
      { name: "Model Governance", href: "/governance/model", icon: Workflow },
      { name: "Input Governance", href: "/governance/input", icon: Inbox },
    ],
  },
  { name: "Settings", href: "/settings", icon: Settings },
];

// Returns true if `href` is the longest matching prefix in the nav tree —
// prevents both the parent and child appearing active simultaneously.
function isHrefActive(href: string, pathname: string, allHrefs: string[]): boolean {
  const matches = pathname === href || pathname.startsWith(href + "/");
  if (!matches) return false;
  const longerMatch = allHrefs.some(
    (h) => h !== href && h.startsWith(href + "/") && (pathname === h || pathname.startsWith(h + "/"))
  );
  return !longerMatch;
}

// localStorage key — v3 schema stores a single section name (accordion),
// not the v2 multi-open object. The old key is ignored silently.
const SECTION_KEY = "sidebar-section-v3";
const COLLAPSED_KEY = "sidebar-collapsed";

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  // Accordion: at most one section open at a time. null = all closed.
  const [expandedSection, setExpandedSection] = useState<string | null>(null);

  // Restore persisted state on mount.
  useEffect(() => {
    if (localStorage.getItem(COLLAPSED_KEY) === "true") setCollapsed(true);
    const saved = localStorage.getItem(SECTION_KEY);
    if (saved) setExpandedSection(saved);
  }, []);

  // Flatten all hrefs once for active-detection.
  const allHrefs = navigation.flatMap((i) => [
    ...(i.href ? [i.href] : []),
    ...(i.children ?? []).map((c) => c.href),
  ]);

  // Auto-open the section whose child is the current page. Runs on path
  // change. In accordion mode this also implicitly closes any other section.
  useEffect(() => {
    const owner = navigation.find(
      (item) =>
        item.children?.some((c) => isHrefActive(c.href, pathname, allHrefs))
    );
    if (owner && owner.name !== expandedSection) {
      setExpandedSection(owner.name);
      localStorage.setItem(SECTION_KEY, owner.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      localStorage.setItem(COLLAPSED_KEY, String(!prev));
      return !prev;
    });
  };

  const toggleSection = (name: string) => {
    setExpandedSection((prev) => {
      const next = prev === name ? null : name;
      if (next) localStorage.setItem(SECTION_KEY, next);
      else localStorage.removeItem(SECTION_KEY);
      return next;
    });
  };

  return (
    <div
      className={cn(
        "flex flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-300 ease-out",
        collapsed ? "w-16" : "w-64"
      )}
    >
      {/* Logo / Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-4">
        <Shield className="h-8 w-8 shrink-0 text-primary" />
        {!collapsed && (
          <div className="overflow-hidden">
            <h1 className="text-base font-bold leading-tight text-foreground">Risk Nexus</h1>
            <p className="text-[11px] font-medium tracking-wide text-primary/80">
              Risk Intelligence
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
        {navigation.map((item) => {
          const isLink = !!item.href;
          const isActive = isLink && isHrefActive(item.href!, pathname, allHrefs);
          const hasChildren = !!item.children?.length;
          const childActive = (item.children ?? []).some((c) =>
            isHrefActive(c.href, pathname, allHrefs)
          );
          const isExpanded = expandedSection === item.name;

          // ── Pure section header (no href; clicking toggles children) ──
          if (!isLink && hasChildren) {
            return (
              <div key={item.name}>
                <button
                  onClick={() => !collapsed && toggleSection(item.name)}
                  aria-expanded={isExpanded}
                  aria-controls={`section-${item.name}`}
                  title={collapsed ? item.name : undefined}
                  className={cn(
                    "group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150",
                    collapsed && "justify-center px-0",
                    childActive
                      ? "text-foreground"
                      : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                  )}
                >
                  <item.icon
                    className={cn(
                      "h-5 w-5 shrink-0 transition-colors",
                      childActive && "text-primary"
                    )}
                  />
                  {!collapsed && (
                    <>
                      <span className="flex-1 text-left">{item.name}</span>
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ease-out",
                          isExpanded && "rotate-180"
                        )}
                      />
                    </>
                  )}
                </button>
                {!collapsed && (
                  <CollapsibleChildList
                    id={`section-${item.name}`}
                    open={isExpanded}
                    navChildren={item.children!}
                    pathname={pathname}
                    allHrefs={allHrefs}
                  />
                )}
              </div>
            );
          }

          // ── Standard link, optionally with children ──
          return (
            <div key={item.name}>
              <div className="flex items-stretch">
                <Link
                  href={item.href!}
                  aria-current={isActive ? "page" : undefined}
                  title={collapsed ? item.name : undefined}
                  className={cn(
                    "group relative flex flex-1 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150",
                    collapsed && "justify-center px-0",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : childActive
                      ? "text-foreground hover:bg-accent/70"
                      : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                  )}
                >
                  {/* Left accent bar — only on the active page */}
                  {isActive && !collapsed && (
                    <span
                      aria-hidden
                      className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary"
                    />
                  )}
                  <item.icon
                    className={cn(
                      "h-5 w-5 shrink-0 transition-colors",
                      isActive ? "text-primary" : childActive && "text-primary/70"
                    )}
                  />
                  {!collapsed && <span className="flex-1">{item.name}</span>}
                </Link>
                {!collapsed && hasChildren && (
                  <button
                    onClick={() => toggleSection(item.name)}
                    aria-expanded={isExpanded}
                    aria-controls={`section-${item.name}`}
                    aria-label={`Toggle ${item.name} subsection`}
                    className="ml-1 rounded-md px-1.5 text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground"
                  >
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 transition-transform duration-200 ease-out",
                        isExpanded && "rotate-180"
                      )}
                    />
                  </button>
                )}
              </div>
              {!collapsed && hasChildren && (
                <CollapsibleChildList
                  id={`section-${item.name}`}
                  open={isExpanded}
                  navChildren={item.children!}
                  pathname={pathname}
                  allHrefs={allHrefs}
                />
              )}
            </div>
          );
        })}
      </nav>

      {/* Collapse Toggle + Footer */}
      <div className="border-t border-sidebar-border p-2">
        <button
          onClick={toggleCollapsed}
          className="flex w-full items-center justify-center gap-2 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4" />
              <span className="text-xs">Collapse</span>
            </>
          )}
        </button>
        {!collapsed && (
          <p className="mt-2 px-2 text-[10px] uppercase tracking-wider text-muted-foreground/40">
            v0.1.0 · POC
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Smoothly expands/collapses the child list using the CSS grid-template-rows
 * trick — goes from 0fr → 1fr with a transition, so inner content can be
 * any height without measuring it. Inner wrapper needs overflow-hidden so
 * content doesn't spill during the in-between frames.
 */
function CollapsibleChildList({
  id,
  open,
  navChildren,
  pathname,
  allHrefs,
}: {
  id: string;
  open: boolean;
  navChildren: NavChild[];
  pathname: string;
  allHrefs: string[];
}) {
  return (
    <div
      id={id}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      )}
    >
      <div className="overflow-hidden">
        <div className="ml-[18px] mt-0.5 space-y-0.5 border-l border-sidebar-border/70 pl-2 pb-0.5">
          {navChildren.map((child) => {
            const isChildActive = isHrefActive(child.href, pathname, allHrefs);
            return (
              <Link
                key={child.name}
                href={child.href}
                aria-current={isChildActive ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-150",
                  isChildActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                )}
              >
                {isChildActive && (
                  <span
                    aria-hidden
                    className="absolute -left-[9px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-primary"
                  />
                )}
                <child.icon
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    isChildActive ? "text-primary" : "text-muted-foreground/70"
                  )}
                />
                <span>{child.name}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
