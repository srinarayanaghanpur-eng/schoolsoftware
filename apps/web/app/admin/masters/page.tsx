"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Layers, Search } from "lucide-react";
import type { Module, Permission } from "@sri-narayana/shared";
import { PageHeader } from "@/components/PageHeader";
import { useAdminSession } from "@/components/AdminSessionContext";
import { MASTER_CONFIGS, type MasterConfig } from "@/lib/masterConfig";
import { isAdminHrefEnabled } from "@/lib/portalConfig";
import { usePortalConfig } from "@/lib/usePortalConfig";

type GroupDef = {
  title: string;
  description: string;
  modules: Module[];
};

const GROUPS: GroupDef[] = [
  {
    title: "Academics & Examinations",
    description: "Exam types, grades, cocurricular areas, assessments, schedules, remarks, and lesson plans.",
    modules: ["exams", "academics"]
  },
  {
    title: "Students, Attendance & IDs",
    description: "Student houses, categories, ID card designs, and QR attendance sessions.",
    modules: ["students", "attendance"]
  },
  {
    title: "Finance & Accounts",
    description: "Fee types, fee groups, income/expense heads, and school bank accounts.",
    modules: ["fees"]
  },
  {
    title: "HR & Payroll",
    description: "Departments, designations, leave types, salary templates, staff loans, and appraisals.",
    modules: ["staff", "payroll"]
  },
  {
    title: "Communication & Engagement",
    description: "PTM meetings/notes, photo gallery albums, and surveys.",
    modules: ["communication"]
  },
  {
    title: "Compliance & Platform Settings",
    description: "Custom admission fields, compliance checklists, payment gateways, and subscription plans.",
    modules: ["settings"]
  }
];

function groupTitleFor(config: MasterConfig): string {
  const found = GROUPS.find((g) => g.modules.includes(config.module));
  return found?.title ?? "Other Masters";
}

export default function MastersHubPage() {
  const { hasPermission } = useAdminSession();
  const { config: portalConfig } = usePortalConfig();
  const [search, setSearch] = useState("");

  const visibleMasters = useMemo(() => {
    const term = search.trim().toLowerCase();
    return MASTER_CONFIGS.filter((item) => {
      if (!hasPermission(`${item.module}.view` as Permission)) return false;
      if (!isAdminHrefEnabled(`/admin/masters/${item.slug}`, portalConfig)) return false;
      if (!term) return true;
      return (
        item.title.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term) ||
        item.slug.toLowerCase().includes(term)
      );
    });
  }, [hasPermission, portalConfig, search]);

  const sections = useMemo(() => {
    const map = new Map<string, MasterConfig[]>();
    for (const group of GROUPS) map.set(group.title, []);
    for (const item of visibleMasters) {
      const key = groupTitleFor(item);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return GROUPS.map((group) => ({
      ...group,
      items: map.get(group.title) ?? []
    })).filter((section) => section.items.length > 0);
  }, [visibleMasters]);

  return (
    <>
      <PageHeader
        title="Setup & Masters"
        description="Browse and configure every school master table, template, and workflow registry."
      />

      <section className="space-y-6 p-4 md:p-7">
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              className="field !pl-10"
              placeholder="Search masters (classrooms, PTM, loans, fee groups, custom fields…)"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl bg-muted px-3.5 py-2 text-xs font-extrabold text-muted-foreground">
            <Layers size={15} className="text-primary" />
            <span>{visibleMasters.length} master{visibleMasters.length === 1 ? "" : "s"} available</span>
          </div>
        </div>

        {sections.length === 0 ? (
          <div className="card p-8 text-center">
            <p className="text-base font-extrabold text-foreground">No masters match your search or permissions</p>
            <p className="mt-1 text-sm font-medium text-muted-foreground">
              Clear the search filter or check role permissions in Users &amp; Roles.
            </p>
          </div>
        ) : (
          sections.map((section) => (
            <div key={section.title} className="space-y-3">
              <div>
                <h2 className="text-base font-extrabold text-foreground">{section.title}</h2>
                <p className="text-xs font-medium text-muted-foreground">{section.description}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {section.items.map((item) => (
                  <Link
                    key={item.slug}
                    href={`/admin/masters/${item.slug}`}
                    className="card group flex flex-col justify-between gap-3 p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-foreground group-hover:text-primary">
                          {item.title}
                        </h3>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                          {item.module}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-medium leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 text-xs font-extrabold text-primary">
                      <span>Open {item.title}</span>
                      <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}
