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
  FileText,
  MessageSquare,
  Rss,
  Shield,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Settings,
  FlaskConical,
  Zap,
  Database,
} from "lucide-react";
import { cn } from "@/lib/utils";

type IconType = typeof LayoutDashboard;

type NavChild = { name: string; href: string; icon: IconType };

type NavItem = {
  name: string;
  icon: IconType;
  href?: string;       // omit for pure section headers (Risk Intel, Data Operations)
  children?: NavChild[];
};

const navigation: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Briefing", href: "/briefing", icon: FileText },
  { name: "Graph", href: "/graph", icon: Network },
  {
    name: "Scenarios",
    href: "/scenarios",
    icon: FlaskConical,
    children: [{ name: "Macro Shock", href: "/scenarios/macro", icon: Zap }],
  },
  {
    name: "Risk Intel",
    icon: ShieldAlert,
    children: [
      { name: "Risks", href: "/risks", icon: AlertTriangle },
      { name: "Alerts", href: "/alerts", icon: Bell },
      { name: "Watchlist", href: "/watchlist", icon: Eye },
      { name: "Risk Appetite", href: "/risk-appetite", icon: Gauge },
    ],
  },
  {
    name: "Data Operations",
    icon: Database,
    children: [
      { name: "Signals", href: "/signals", icon: Radio },
      { name: "Sources", href: "/sources", icon: Rss },
      { name: "Pipeline", href: "/pipeline", icon: Activity },
      { name: "Upload", href: "/upload", icon: Upload },
    ],
  },
  { name: "Copilot", href: "/copilot", icon: MessageSquare },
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

const SECTIONS_KEY = "sidebar-sections-v2";

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Restore collapsed state on mount
  useEffect(() => {
    const stored = localStorage.getItem("sidebar-collapsed");
    if (stored === "true") setCollapsed(true);

    const sections = localStorage.getItem(SECTIONS_KEY);
    if (sections) {
      try {
        setExpanded(JSON.parse(sections));
      } catch {}
    }
  }, []);

  // Auto-expand any section containing the active page
  useEffect(() => {
    const allHrefs = navigation.flatMap((i) => [
      ...(i.href ? [i.href] : []),
      ...(i.children ?? []).map((c) => c.href),
    ]);
    setExpanded((prev) => {
      let changed = false;
      const next = { ...prev };
      navigation.forEach((item) => {
        if (
          item.children &&
          item.children.some((c) => isHrefActive(c.href, pathname, allHrefs))
        ) {
          if (!next[item.name]) {
            next[item.name] = true;
            changed = true;
          }
        }
      });
      if (changed) {
        localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
        return next;
      }
      return prev;
    });
  }, [pathname]);

  const toggle = () => {
    setCollapsed((prev) => {
      localStorage.setItem("sidebar-collapsed", String(!prev));
      return !prev;
    });
  };

  const toggleSection = (name: string) => {
    setExpanded((prev) => {
      const next = { ...prev, [name]: !prev[name] };
      localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const allHrefs = navigation.flatMap((i) => [
    ...(i.href ? [i.href] : []),
    ...(i.children ?? []).map((c) => c.href),
  ]);

  return (
    <div
      className={cn(
        "flex flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300",
        collapsed ? "w-16" : "w-64"
      )}
    >
      {/* Logo */}
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-4">
        <Shield className="h-8 w-8 shrink-0 text-primary" />
        {!collapsed && (
          <div className="overflow-hidden">
            <h1 className="text-sm font-bold leading-tight text-foreground">AI Risk</h1>
            <p className="text-xs text-primary">Intelligence Platform</p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-4">
        {navigation.map((item) => {
          const isLink = !!item.href;
          const isActive = isLink && isHrefActive(item.href!, pathname, allHrefs);
          const hasChildren = !!item.children?.length;
          const childActive = (item.children ?? []).some((c) =>
            isHrefActive(c.href, pathname, allHrefs)
          );
          const isExpanded = expanded[item.name] ?? false;

          // ---- Pure section header (no href, just children toggle) ----
          if (!isLink && hasChildren) {
            return (
              <div key={item.name}>
                <button
                  onClick={() => !collapsed && toggleSection(item.name)}
                  title={collapsed ? item.name : undefined}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                    collapsed && "justify-center px-0",
                    childActive
                      ? "border-l-2 border-primary/50 text-foreground"
                      : "border-l-2 border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {!collapsed && (
                    <>
                      <span className="flex-1 text-left">{item.name}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                    </>
                  )}
                </button>
                {!collapsed && isExpanded && (
                  <ChildList
                    children={item.children!}
                    pathname={pathname}
                    allHrefs={allHrefs}
                  />
                )}
              </div>
            );
          }

          // ---- Standard link, optionally with children ----
          return (
            <div key={item.name}>
              <div className="flex items-stretch">
                <Link
                  href={item.href!}
                  title={collapsed ? item.name : undefined}
                  className={cn(
                    "flex flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                    collapsed && "justify-center px-0",
                    isActive
                      ? "border-l-2 border-primary bg-primary/10 text-primary"
                      : childActive
                      ? "border-l-2 border-primary/40 text-foreground hover:bg-accent"
                      : "border-l-2 border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {!collapsed && <span className="flex-1">{item.name}</span>}
                </Link>
                {!collapsed && hasChildren && (
                  <button
                    onClick={() => toggleSection(item.name)}
                    className="ml-1 rounded-md px-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    aria-label={`Toggle ${item.name} subsection`}
                  >
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
              {!collapsed && hasChildren && isExpanded && (
                <ChildList
                  children={item.children!}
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
          onClick={toggle}
          className="flex w-full items-center justify-center gap-2 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
          <p className="mt-2 px-2 text-xs text-muted-foreground/50">v0.1.0 - POC</p>
        )}
      </div>
    </div>
  );
}

function ChildList({
  children,
  pathname,
  allHrefs,
}: {
  children: NavChild[];
  pathname: string;
  allHrefs: string[];
}) {
  return (
    <div className="ml-5 mt-0.5 space-y-0.5 border-l border-sidebar-border pl-2">
      {children.map((child) => {
        const isChildActive = isHrefActive(child.href, pathname, allHrefs);
        return (
          <Link
            key={child.name}
            href={child.href}
            className={cn(
              "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-150",
              isChildActive
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <child.icon className="h-3.5 w-3.5 shrink-0" />
            <span>{child.name}</span>
          </Link>
        );
      })}
    </div>
  );
}
