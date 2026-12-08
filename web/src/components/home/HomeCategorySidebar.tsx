import { useEffect, useState } from 'react';
import { CategoryIcon } from '../icons';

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

const MOBILE_PREVIEW_COUNT = 6;

/** 首页类别侧栏：只负责类别导航呈现 */
export default function HomeCategorySidebar({ groups, category, onSelect }: HomeCategorySidebarProps) {
  const [showAllCategories, setShowAllCategories] = useState(false);
  const hiddenCategoryCount = Math.max(0, groups.length - MOBILE_PREVIEW_COUNT);

  useEffect(() => {
    const selectedIndex = groups.findIndex((group) => group.key === category);
    if (selectedIndex >= MOBILE_PREVIEW_COUNT) setShowAllCategories(true);
  }, [groups, category]);

  return (
    <aside className="home-sidebar" aria-label="软件类别">
      <div className="home-sidebar-heading">
        <span>软件分类</span>
        <span className="home-category-count">{Math.max(0, groups.length - 1)} 个分类</span>
      </div>
      <nav className="cat-nav" id="home-category-nav" aria-label="软件分类筛选">
        {groups.map((group, index) => {
          const active = category === group.key;
          return (
            <button
              key={group.key || 'all'}
              type="button"
              className={`cat-nav-item${active ? ' active' : ''}${index >= MOBILE_PREVIEW_COUNT && !showAllCategories ? ' cat-nav-item-collapsed' : ''}`}
              onClick={() => onSelect(group.key)}
              aria-pressed={active}
              title={group.desc || group.label}
            >
              <span className="cat-nav-head">
                <span className="cat-nav-label-wrap">
                  <span className="cat-nav-icon" aria-hidden="true">
                    <CategoryIcon category={group.key} size={16} />
                  </span>
                  <span className="cat-nav-label">{group.label}</span>
                </span>
                {/* 「全部」的数量就是结果条里的总数，此处不重复 */}
                {group.key ? <span className="cat-nav-count">{group.count}</span> : null}
              </span>
              {group.desc && <span className="cat-nav-desc">{group.desc}</span>}
            </button>
          );
        })}
      </nav>
      {hiddenCategoryCount > 0 && (
        <button
          type="button"
          className="category-more-toggle"
          aria-expanded={showAllCategories}
          aria-controls="home-category-nav"
          onClick={() => setShowAllCategories((expanded) => !expanded)}
        >
          {showAllCategories ? '收起分类' : `更多分类（+${hiddenCategoryCount}）`}
          <span aria-hidden="true">{showAllCategories ? '⌃' : '⌄'}</span>
        </button>
      )}
    </aside>
  );
}
