import type { SoftwareEntry } from '../types';
import { PLATFORM_LABELS } from '../types';

/** 平台缩写，避免卡片拥挤 */
const PF_SHORT: Record<string, string> = {
  windows: 'Win',
  macos: 'Mac',
  linux: 'Linux',
};

export interface FamilyVariantPickerProps {
  /** 家族成员条目（按父条目的 members 顺序，通常由新到旧） */
  members: SoftwareEntry[];
  /** 当前选中的成员 id */
  selectedId: string | null;
  /** 选择某个成员 */
  onSelect: (id: string) => void;
  /** 家族名（用于提示文案） */
  familyName?: string;
}

/**
 * 家族版本选择器
 *
 * 用于「多版本合一」的家族条目（如 OpenJDK 多大大版本）：把成员以大版本为粒度
 * 平铺成可点击的选项卡，选择后详情页的下载 / 校验和 / 教程 / 历史版本同步切换。
 * 结构通用，Node.js、Python 等未来聚合的家族可直接复用。
 */
export default function FamilyVariantPicker({
  members,
  selectedId,
  onSelect,
  familyName,
}: FamilyVariantPickerProps) {
  if (members.length === 0) return null;

  const current = members.find((m) => m.id === selectedId);

  return (
    <section className="panel reveal family-picker" aria-label="选择版本">
      <div className="panel-head">
        <span className="label">select_version</span>
        <span className="panel-head-hint">{members.length} 个版本</span>
      </div>
      <div className="panel-body">
        <p className="family-picker-hint">
          选择需要的版本，下方<b>下载、SHA256 校验和、教程与历史版本</b>会同步切换。
          {current && (
            <>
              {' '}当前选中：
              <b>
                {current.name}（v{current.version}）
              </b>
            </>
          )}
        </p>
        <div className="family-grid" role="listbox" aria-label={familyName ? `${familyName} 版本` : '版本列表'}>
          {members.map((m) => {
            const active = m.id === selectedId;
            return (
              <button
                key={m.id}
                type="button"
                role="option"
                aria-selected={active}
                className={`family-item${active ? ' active' : ''}`}
                onClick={() => onSelect(m.id)}
                title={`${m.name} · v${m.version}`}
              >
                <span className="family-item-head">
                  <span className="family-item-name">{m.name}</span>
                  {m.lts && <span className="family-lts">LTS</span>}
                  {active && <span className="family-item-cur">当前</span>}
                </span>
                <span className="family-item-ver">v{m.version}</span>
                <span className="family-item-platforms">
                  {m.platforms.map((p) => (
                    <span key={p} className="family-pf">
                      {PF_SHORT[p] ?? PLATFORM_LABELS[p] ?? p}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}