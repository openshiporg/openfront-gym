import { Metadata } from "next";
import { Search } from "lucide-react";
import ClassGrid from "@/features/storefront/modules/classes/components/class-grid";
import ClassFilters from "@/features/storefront/modules/classes/components/class-filters";
import { PageHead } from "@/features/storefront/modules/common/page-head";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Classes",
    description: "Class formats by level and length, each linked to its dated sessions.",
  };
}

export async function ClassesPage({
  searchParams,
}: {
  searchParams?: Promise<Partial<Record<"difficulty" | "duration" | "q" | "after", string | string[]>>>;
}) {
  const resolved = searchParams ? await searchParams : undefined;
  // Repeated URL keys are arrays. Use the same scalar values for the form,
  // filter links and class query instead of serializing arrays as comma lists.
  const q = typeof resolved?.q === "string" ? resolved.q : undefined;
  const difficulty = typeof resolved?.difficulty === "string" && resolved.difficulty ? resolved.difficulty : "all";
  const duration = typeof resolved?.duration === "string" && resolved.duration ? resolved.duration : "all";

  return (
    <div className="sf-page">
      <div className="sf-wrap">
        <PageHead title="Classes" />

        <div className="sf-stack">
          <form action="/classes" role="search" className="sf-row" data-gap="sm">
            <label className="sf-search" style={{ flex: "1 1 16rem" }}>
              <span className="sr-only">Search classes</span>
              <Search aria-hidden="true" />
              <input key={q ?? ""} name="q" type="search" defaultValue={q} placeholder="Search classes" className="sf-input" />
            </label>
            <input type="hidden" name="difficulty" value={difficulty} />
            <input type="hidden" name="duration" value={duration} />
            <button type="submit" className="sf-btn">Search</button>
          </form>
          <ClassFilters q={q} selectedDifficulty={difficulty} selectedDuration={duration} />
        </div>

        <div style={{ marginTop: 28 }}>
          <ClassGrid q={q} difficulty={difficulty} duration={duration} after={typeof resolved?.after === "string" ? resolved.after.slice(0, 100) : undefined} />
        </div>
      </div>
    </div>
  );
}
