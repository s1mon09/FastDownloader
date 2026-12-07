import { useEffect, useState } from 'react';
import { CategoryIcon } from '../icons';
import type { HomeCategoryGroup } from './HomeCategorySidebar';

type HomeCategoryShortcutsProps = {
  groups: HomeCategoryGroup[];
  category: string;
  onSelect: (category: string) => void;
};

const MOBILE_PREVIEW_COUNT = 6;

/**
 * 首屏分类快捷入口
 *
 * 侧栏分类在长页面里不够显眼，这里在搜索框下方再给出一排带图标的分类胶囊，
 * 让「不知道搜什么」的用户可以按类别直接筛选，无需先滚动到目录区。
 */
export default function HomeCategoryShortcuts({ groups, category, onSelect }: HomeCategoryShortcutsProps) {
  const [showAllCategories, setShowAllCategories] = useState(false);
  const hiddenCategoryCount = Math.max(0, groups.length - MOBILE_PREVIEW_COUNT);

  useEffect(() => {
    const selectedIndex = groups.findIndex((group) => group.key === category);
    if (selectedIndex >= MOBILE_PREVIEW_COUNT) setShowAllCategories(true);
  }, [groups, category]);

  // 目录尚未加载时只有「全部」一项，展示出来既无帮助又容易造成布局跳动
  if (!groups.some((group) => group.key)) return null;

  return (
    <nav className="hero-categories" aria-label="按分类快捷找软件">
      <span className="hero-categories-label">按分类找</span>
      {groups.map((group, index) => {
        const active = category === group.key;
        return (
          <button
            key={group.key || 'all'}
            type="button"
            className={`hero-category-chip${active ? ' active' : ''}${index >= MOBILE_PREVIEW_COUNT && !showAllCategories ? ' hero-category-chip-collapsed' : ''}`}
            aria-pressed={active}
            title={group.desc ? `${group.desc}${group.count > 0 ? ` · ${group.count} 款` : ''}` : group.label}
            onClick={() => onSelect(group.key)}
          >
            <span className="hero-category-icon" aria-hidden="true">
              <CategoryIcon category={group.key} size={15} />
            </span>
            <span className="hero-category-label">{group.label}</span>
          </button>
        );
      })}
      {hiddenCategoryCount > 0 && (
        <button
          type="button"
          className="hero-category-more"
          aria-expanded={showAllCategories}
          onClick={() => setShowAllCategories((expanded) => !expanded)}
        >
          {showAllCategories ? '收起分类' : `更多分类（+${hiddenCategoryCount}）`}
          <span aria-hidden="true">{showAllCategories ? '⌃' : '⌄'}</span>
        </button>
      )}
    </nav>
  );
}
