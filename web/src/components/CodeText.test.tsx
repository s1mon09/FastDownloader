import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CodeText from './CodeText';

describe('CodeText', () => {
  it('只在路径分隔处给出断点，协议头不与主机分离', () => {
    const url = 'http://127.0.0.1:5173/api/software/python';
    const { container } = render(<CodeText text={url} />);
    const code = container.querySelector('code');
    expect(code).not.toBeNull();
    // 文本内容必须与原串完全一致：不掺零宽字符，否则手动复制粘进终端会失效
    expect(code?.textContent).toBe(url);
    // 主机后、/api/、/software/ 各一个断点，协议里的两个斜杠不算
    expect(container.querySelectorAll('wbr')).toHaveLength(3);
    expect(code?.firstChild?.textContent).toBe('http://127.0.0.1:5173/');
  });

  it('命令行里的地址同样可从路径处换行', () => {
    const cmd = "curl -s https://kodao.site/api/software/node | jq '.version'";
    const { container } = render(<CodeText text={cmd} />);
    expect(container.querySelector('code')?.textContent).toBe(cmd);
    expect(container.querySelectorAll('wbr')).toHaveLength(3);
  });

  it('没有分隔符的普通命令不额外插入断点', () => {
    const { container } = render(<CodeText text="sudo apt install python3 -y" />);
    expect(container.querySelectorAll('wbr')).toHaveLength(0);
  });
});
