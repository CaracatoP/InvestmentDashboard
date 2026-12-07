import { NavLink } from "react-router-dom";

export function SectionTabs({ label, items }: { label: string; items: ReadonlyArray<{ label: string; path: string }> }) {
  return (
    <nav aria-label={label} className="scrollbar-thin mb-6 flex gap-5 overflow-x-auto overflow-y-hidden border-b border-line">
      {items.map((item, index) => (
        <NavLink
          key={item.path}
          to={item.path}
          end={index === 0}
          className={({ isActive }) =>
            `-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 text-sm transition-colors ${isActive ? "border-accent font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
