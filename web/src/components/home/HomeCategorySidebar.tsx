export type HomeCategoryGroup = {
  key: string;
  label: string;
  count: number;
  desc?: string;
};

type HomeCategorySidebarProps = {
  groups: HomeCategoryGroup[];
  category: string;
  onSelect: (category: string) => void;
};

/** 首页类别侧栏：只负责类别导航呈现 */
export default function HomeCategorySidebar({ groups, category, onSelect }: HomeCategorySidebarProps) {
  return (
    <aside className="home-sidebar" aria-label="软件类别">
      <div className="home-sidebar-heading">软件分类</div>
      <nav className="cat-nav">
        {groups.map((group) => {
          const active = category === group.key;
          return (
            <button
              key={group.key || 'all'}
              type="button"
              className={`cat-nav-item${active ? ' active' : ''}`}
              onClick={() => onSelect(group.key)}
              aria-pressed={active}
              title={group.desc || group.label}
            >
              <span className="cat-nav-head">
                <span className="cat-nav-label">{group.label}</span>
                <span className="cat-nav-count">{group.count}</span>
              </span>
              {group.desc && <span className="cat-nav-desc">{group.desc}</span>}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
