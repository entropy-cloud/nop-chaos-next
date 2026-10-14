import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
import { JsonView, allExpanded, defaultStyles } from 'react-json-view-lite';
import { stringify } from 'yaml';
import { Tabs, TabsList, TabsTrigger } from './tabs.js';
import { t } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';
function JsonViewer({ data, defaultExpand = true, expandLevel, className }) {
    const shouldExpandNode = typeof expandLevel === 'number'
        ? (level) => level < expandLevel
        : defaultExpand
            ? allExpanded
            : (level) => level === 0;
    return (_jsx("div", { className: cn('nop-json-viewer json-viewer', className), children: _jsx(JsonView, { data: data, shouldExpandNode: shouldExpandNode, style: defaultStyles }) }));
}
function DataViewer({ data, defaultExpand = true, className }) {
    const [format, setFormat] = React.useState('json');
    // YAML serialization only when the YAML tab is actually shown — stringifying
    // large documents on every render while the JSON tab is active is waste.
    const yaml = format === 'yaml' ? safeYaml() : undefined;
    function safeYaml() {
        try {
            return { text: stringify(data, { lineWidth: 0 }) };
        }
        catch (error) {
            // WA-ui-005: swallowing into '' rendered a blank pane indistinguishable
            // from empty data — keep the failure observable and surface a placeholder.
            console.warn('[ui] DataViewer: YAML serialization failed', error);
            return { failed: true };
        }
    }
    return (_jsx("div", { className: cn('flex flex-col', className), children: _jsxs("div", { className: "flex flex-col space-y-2", children: [_jsx(Tabs, { value: format, onValueChange: (value) => setFormat(value), children: _jsxs(TabsList, { className: "grid w-full grid-cols-2 gap-2", children: [_jsx(TabsTrigger, { value: "json", children: "JSON" }), _jsx(TabsTrigger, { value: "yaml", children: "YAML" })] }) }), _jsx("div", { className: "overflow-auto min-h-[300px] max-h-[calc(100vh-200px)]", children: format === 'json' ? (_jsx(JsonViewer, { data: data, defaultExpand: defaultExpand })) : (_jsx("pre", { className: "font-mono text-xs leading-relaxed whitespace-pre", children: yaml && 'text' in yaml ? yaml.text : t('flux.jsonViewer.yamlError') })) })] }) }));
}
export { JsonViewer, DataViewer };
