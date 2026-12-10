import { Fragment } from 'react';

/**
 * 命令 / 接口地址的换行策略
 *
 * 窄屏上这些串常被 `overflow-wrap: anywhere` 从中间劈开，
 * 看起来像 `sof|tware`、`jq '.plat|forms'`，读起来要自己拼回去。
 * 这里在 `/`、`?`、`&` 之后插入 <wbr>：浏览器优先在这些位置断行，
 * 只有在单个路径段本身超宽时才继续退化成任意断行。
 *
 * 用 <wbr> 而不是零宽空格：零宽字符会被一起复制走，粘进终端里命令就废了。
 */
export default function CodeText({ text, className }: { text: string; className?: string }) {
  // 断点放在 / ? & 之后；紧跟协议头（"http://"）的两个斜杠除外，
  // 否则浏览器会把 "http://" 单独甩到一行行首
  const parts = text.split(/(?<=[^:/][/?&])/);
  return (
    <code className={className}>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {part}
          {index < parts.length - 1 && <wbr />}
        </Fragment>
      ))}
    </code>
  );
}
