import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const currentDir = dirname(fileURLToPath(import.meta.url));
const mainSrcDir = dirname(currentDir);
const mainAppDir = dirname(mainSrcDir);
const repoRoot = dirname(dirname(mainAppDir));

function readRepoFile(...segments: string[]) {
  return readFileSync(join(repoRoot, ...segments), 'utf8');
}

describe('theme and styling contracts', () => {
  it('uses the main app Tailwind config from the CSS entrypoint', () => {
    const tailwindEntry = readRepoFile('apps', 'main', 'src', 'styles', 'tailwind.css');
    const mainEntry = readRepoFile('apps', 'main', 'src', 'main.tsx');

    expect(tailwindEntry).toContain("@config '../../tailwind.config.ts';");
    expect(tailwindEntry).not.toContain("@config '../../../../tailwind.config.ts';");
    expect(mainEntry).toContain("import '@nop-chaos/theme-tokens/styles.css';");
    expect(mainEntry).not.toContain('../../../packages/theme-tokens/src/styles.css');
    expect(mainEntry).toContain("import './styles/flux-host-token-extension.css';");
    expect(mainEntry.indexOf('@nop-chaos/theme-tokens/styles.css')).toBeLessThan(
      mainEntry.indexOf('./styles/flux-host-token-extension.css'),
    );
  });

  it('scans the canonical @nop-chaos/ui source for Tailwind classes', () => {
    const mainTailwindConfig = readRepoFile('apps', 'main', 'tailwind.config.ts');
    const rootTailwindConfig = readRepoFile('tailwind.config.ts');
    const hostTailwindExtension = readRepoFile(
      'apps',
      'main',
      'src',
      'styles',
      'fluxHostTailwindExtension.ts',
    );

    expect(mainTailwindConfig).toContain("'../../flux-lib/ui/src/**/*.{ts,tsx}'");
    expect(mainTailwindConfig).not.toContain("'../../packages/ui/src/**/*.{ts,tsx}'");
    expect(rootTailwindConfig).toContain('createNopTailwindPreset');
    expect(rootTailwindConfig).toContain('fluxHostTokenExtension.tailwindThemeExtension');
    expect(hostTailwindExtension).toContain('defineHostTokenExtension');
  });

  it('uses @nop-chaos/ui as the canonical table row helper owner', () => {
    const flowEditorPage = readRepoFile('apps', 'main', 'src', 'pages', 'flow-editor', 'index.tsx');
    const masterDetailTable = readRepoFile(
      'apps',
      'main',
      'src',
      'pages',
      'data-management',
      'master-detail',
      'components',
      'MasterDetailTable.tsx',
    );
    const itemsSection = readRepoFile(
      'apps',
      'main',
      'src',
      'pages',
      'data-management',
      'master-detail',
      '[id]',
      'components',
      'ItemsSection.tsx',
    );
    const legacyHelperPath = join(repoRoot, 'apps', 'main', 'src', 'lib', 'tableRowClassName.ts');

    expect(flowEditorPage).toContain("from '@nop-chaos/ui';");
    expect(flowEditorPage).toContain('getTableRowClassName');
    expect(masterDetailTable).toContain("from '@nop-chaos/ui';");
    expect(masterDetailTable).toContain('getTableRowClassName');
    expect(itemsSection).toContain("from '@nop-chaos/ui';");
    expect(itemsSection).toContain('getTableRowClassName');
    expect(existsSync(legacyHelperPath)).toBe(false);
  });

  it('defines --field-label-width in host styles and consumes it in the flux bundle and host spacing copy', () => {
    const indexCss = readRepoFile('apps', 'main', 'src', 'styles', 'index.css');
    const hostSpacingCss = readRepoFile('apps', 'main', 'src', 'styles', 'flux-spacing.css');
    const fluxBundleStyleCss = readRepoFile(
      'apps',
      'main',
      'node_modules',
      '@nop-chaos',
      'flux',
      'dist',
      'style.css',
    );

    expect(indexCss).toContain('--field-label-width: 96px;');
    expect(hostSpacingCss).toContain(
      ".nop-field[data-label-align='left'] [data-slot='field-label']",
    );
    expect(hostSpacingCss).toContain('width: var(--field-label-width, auto);');
    expect(hostSpacingCss).toContain('overflow-wrap: break-word;');
    expect(fluxBundleStyleCss).toContain('width: var(--field-label-width, auto);');
  });

  it('loads base styles before the App module graph so host F-token overrides win', () => {
    const mainEntry = readRepoFile('apps', 'main', 'src', 'main.tsx');
    const firstStyleImport = mainEntry.indexOf('./styles/tailwind.css');
    const appImport = mainEntry.indexOf("import App from './App'");

    // flux-spacing.css 由 App 模块图内的 FluxRouteRenderer 引入；基础 token 样式若晚于
    // App 求值注入，同特异性的 :root F-token 覆盖会被 theme-tokens 默认值整体压掉。
    expect(appImport).toBeGreaterThan(-1);
    expect(firstStyleImport).toBeGreaterThan(-1);
    expect(firstStyleImport).toBeLessThan(appImport);
  });

  it('scopes the legacy-baseline table header background per color mode', () => {
    const hostSpacingCss = readRepoFile('apps', 'main', 'src', 'styles', 'flux-spacing.css');

    // 旧基准表头底色 rgb(247,248,250) 只属于浅色；无差别 :root 会在深色主题下渲染浅色表头。
    expect(hostSpacingCss).toContain(":root[data-mode='light']");
    expect(hostSpacingCss).toContain(":root[data-mode='dark']");
    expect(hostSpacingCss).toMatch(
      /:root\[data-mode='light'\]\s*\{[^}]*--table-header-bg:\s*rgb\(247,\s*248,\s*250\)/,
    );
    expect(hostSpacingCss).toMatch(
      /:root\[data-mode='dark'\]\s*\{[^}]*--table-header-bg:\s*hsl\(var\(--card\)\)/,
    );
    // ux-r12e：粘性列底色必须不透明，宿主需提供 --table-fixed-bg。
    expect(hostSpacingCss).toContain('--table-fixed-bg:');
  });

  it('renders flux CRUD dialog forms with top labels and keeps the query form horizontal', () => {
    const pageJson = JSON.parse(
      readRepoFile('apps', 'main', 'public', 'data', 'flux-nop-auth-user.json'),
    ) as {
      aside: Array<{ type: string; mode?: string }>;
      body: { toolbar: Array<{ id?: string; variant?: string }> };
    };

    // 查询表单（label 左置）保持 horizontal
    expect(pageJson.aside[0]).toMatchObject({ type: 'form', mode: 'horizontal' });

    // 收集全部表单节点
    const forms: Array<{ name?: string; mode?: string; labelAlign?: string }> = [];
    const walk = (node: unknown) => {
      if (Array.isArray(node)) {
        node.forEach(walk);
      } else if (node && typeof node === 'object') {
        const record = node as Record<string, unknown>;
        if (record.type === 'form') {
          forms.push(record as { name?: string; mode?: string; labelAlign?: string });
        }
        Object.values(record).forEach(walk);
      }
    };
    walk(pageJson);

    const dialogForms = forms.filter((form) => form.name !== 'aside');
    expect(dialogForms.map((form) => form.name)).toEqual(
      expect.arrayContaining(['add', 'view', 'edit', 'resetUserPassword']),
    );
    // 弹窗表单 label 落在字段上方：flux 默认（mode 缺省 = normal）即 top
    for (const form of dialogForms) {
      expect(form.mode).toBeUndefined();
      expect(['left', 'right']).not.toContain(form.labelAlign);
    }

    // 破坏性批量操作不用 primary 蓝与新增并列
    const batchDelete = pageJson.body.toolbar.find((button) => button.id === 'batch-delete-button');
    expect(batchDelete).toMatchObject({ variant: 'destructive' });
  });

  it('provides the flux dialog a11y keys that the host ui bridge falls back to', () => {
    for (const lng of ['zh-CN', 'en-US']) {
      const translation = JSON.parse(
        readRepoFile('apps', 'main', 'public', 'locales', lng, 'translation.json'),
      ) as { flux?: Record<string, Record<string, unknown>> };
      const flux = translation.flux ?? {};

      // 缺 key 时 flux-lib/ui 会回退到内置英文表，moveDialog/moveDialogInstructions
      // 连英文表都没有，sr-only 文案会漏原始 key（2026-10-13 实测）。
      expect(flux.dialog?.moveDialog).toBeTruthy();
      expect(flux.dialog?.moveDialogInstructions).toBeTruthy();
      expect(flux.dialog?.close).toBeTruthy();
      expect(flux.combobox?.toggleDropdown).toBeTruthy();
      expect(flux.pagination?.last).toBeTruthy();
    }
  });

  it('stretches the aside panel and flex-aligns crud toolbar buttons', () => {
    const hostSpacingCss = readRepoFile('apps', 'main', 'src', 'styles', 'flux-spacing.css');

    // F23: 部门树面板拉伸到内容列全高（原 align-self: start 使边框悬在半空）
    expect(hostSpacingCss).toMatch(
      /\.nop-page > \[data-slot='page-aside'\]\s*\{[^}]*align-self:\s*stretch/,
    );
    expect(hostSpacingCss).toContain(
      ".nop-page > [data-slot='page-aside'] .nop-form > [data-slot='form-body'] > .nop-fieldset",
    );

    // F22: 工具栏按钮容器改 flex，消除 inline-flex baseline 错位（图标按钮被抬高 ~3px）
    expect(hostSpacingCss).toMatch(
      /\[data-slot='crud-toolbar'\] \[data-slot='crud-toolbar-main'\]\s*\{[^}]*align-items:\s*center/,
    );
  });

  it('budgets dialog height from the real top offset and keeps the title gap outside the scroll area', () => {
    const hostSpacingCss = readRepoFile('apps', 'main', 'src', 'styles', 'flux-spacing.css');

    // F24: 上游固定 max-h(calc(100dvh-2rem)) 与 topAnchored top(--dialog-top-offset=60px)
    // 预算差 44px，矮视口下 footer 被裁切（docs/testing/2026/10-14.md #1）
    expect(hostSpacingCss).toMatch(
      /\[data-slot='dialog-surface'\][^{]*\{[^}]*max-height:\s*calc\(100dvh\s*-\s*var\(--dialog-top-offset/,
    );

    // F24b: title 下间隔必须在滚动容器（dialog-body）外，body 顶部 padding 清零
    expect(hostSpacingCss).toMatch(
      /\[data-slot='dialog-surface'\] \[data-slot='dialog-header'\]\s*\{[^}]*padding-bottom:\s*16px/,
    );
    expect(hostSpacingCss).toMatch(
      /\[data-slot='dialog-surface'\] \[data-slot='dialog-body'\]\s*\{[^}]*padding-top:\s*0/,
    );
  });
});
