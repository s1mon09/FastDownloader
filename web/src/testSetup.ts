import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

/**
 * 项目此前没有全局清理：RTL 的自动 cleanup 依赖全局 afterEach，
 * 而 vitest 未开启 globals，导致同一文件里多次 render 会累积 DOM，
 * 后写的用例可能查到上一个用例的节点（表现为「找到多个元素」）。
 * 统一在这里清理，新测试不必再各写一遍。
 */
afterEach(cleanup);
