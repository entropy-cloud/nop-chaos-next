import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
import { Dialog as SheetPrimitive } from '@base-ui/react/dialog';
import { t } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';
import { Button } from './button.js';
import { XIcon } from 'lucide-react';
import { createOverlayZIndex } from './overlay-z-index.js';
import { useGlobalZIndex } from '../../hooks/use-global-z-index.js';
import { useSurfaceFocusWrap } from './use-surface-focus-wrap.js';
import { useSheetGestureClose } from './sheet-gesture-close.js';
const { ZIndexContext: SheetZIndexContext, useOverlayZIndex: useSheetOverlayZIndex } = createOverlayZIndex();
const SHEET_SIDE_SIZE_CAPS = {
    xs: [
        'data-[side=left]:sm:max-w-[var(--overlay-size-xs)]',
        'data-[side=right]:sm:max-w-[var(--overlay-size-xs)]',
    ],
    sm: [
        'data-[side=left]:sm:max-w-[var(--overlay-size-sm)]',
        'data-[side=right]:sm:max-w-[var(--overlay-size-sm)]',
    ],
    base: [
        'data-[side=left]:sm:max-w-[var(--overlay-size-base)]',
        'data-[side=right]:sm:max-w-[var(--overlay-size-base)]',
    ],
    md: [
        'data-[side=left]:sm:max-w-[var(--overlay-size-md)]',
        'data-[side=right]:sm:max-w-[var(--overlay-size-md)]',
    ],
    lg: [
        'data-[side=left]:sm:max-w-[var(--overlay-size-lg)]',
        'data-[side=right]:sm:max-w-[var(--overlay-size-lg)]',
    ],
    xl: [
        'data-[side=left]:sm:max-w-[var(--overlay-size-xl)]',
        'data-[side=right]:sm:max-w-[var(--overlay-size-xl)]',
    ],
};
const SheetGestureCloseContext = React.createContext(null);
function Sheet({ gestureClose, onGestureClose, ...props }) {
    const gestureContext = React.useMemo(() => (gestureClose && onGestureClose ? { onGestureClose } : null), [gestureClose, onGestureClose]);
    return (_jsx(SheetGestureCloseContext, { value: gestureContext, children: _jsx(SheetPrimitive.Root, { "data-slot": "sheet", ...props }) }));
}
function SheetTrigger({ ...props }) {
    return _jsx(SheetPrimitive.Trigger, { "data-slot": "sheet-trigger", ...props });
}
function SheetClose({ ...props }) {
    return _jsx(SheetPrimitive.Close, { "data-slot": "sheet-close", ...props });
}
function SheetPortal({ ...props }) {
    return _jsx(SheetPrimitive.Portal, { "data-slot": "sheet-portal", ...props });
}
function SheetOverlay({ className, ...props }) {
    const zIndex = useSheetOverlayZIndex();
    return (_jsx(SheetPrimitive.Backdrop, { "data-slot": "sheet-overlay", className: cn('fixed inset-0 bg-surface-overlay transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs', className), style: zIndex === undefined ? undefined : { zIndex }, ...props }));
}
function SheetContent({ className, children, side = 'right', size = 'sm', showCloseButton = true, onKeyDown: consumerOnKeyDown, ...props }) {
    const zIndex = useGlobalZIndex();
    // plan 587 M1 (declared increment): the sheet joins the shared surface focus
    // compensation (wrap + initial-focus fallback) — neither layer was wired
    // before.
    const popupRef = React.useRef(null);
    const { handleSurfaceKeyDown, setSurfacePopup } = useSurfaceFocusWrap(popupRef);
    // plan 666 M8c: opt-in mobile pull-down-to-close (bottom side only).
    const gestureContext = React.useContext(SheetGestureCloseContext);
    useSheetGestureClose({
        enabled: side === 'bottom' && gestureContext != null,
        onClose: gestureContext?.onGestureClose ?? (() => { }),
    });
    const [sizeCapLeft, sizeCapRight] = SHEET_SIDE_SIZE_CAPS[size];
    return (_jsx(SheetPortal, { children: _jsxs(SheetZIndexContext, { value: zIndex, children: [_jsx(SheetOverlay, {}), _jsxs(SheetPrimitive.Popup, { ref: setSurfacePopup, "data-slot": "sheet-content", "data-side": side, "data-size": size, className: cn('fixed flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:data-ending-style:translate-y-[2.5rem] data-[side=bottom]:data-starting-style:translate-y-[2.5rem] data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:data-ending-style:translate-x-[-2.5rem] data-[side=left]:data-starting-style:translate-x-[-2.5rem] data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=right]:data-ending-style:translate-x-[2.5rem] data-[side=right]:data-starting-style:translate-x-[2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-ending-style:translate-y-[-2.5rem] data-[side=top]:data-starting-style:translate-y-[-2.5rem]', sizeCapLeft, sizeCapRight, className), style: { zIndex }, ...props, onKeyDown: (event) => {
                        handleSurfaceKeyDown(event);
                        consumerOnKeyDown?.(event);
                    }, children: [children, showCloseButton && (_jsxs(SheetPrimitive.Close, { "data-slot": "sheet-close", render: _jsx(Button, { variant: "ghost", className: "absolute top-2 right-2", size: "icon-sm" }), children: [_jsx(XIcon, {}), _jsx("span", { className: "sr-only", children: t('flux.sheet.close') })] }))] })] }) }));
}
function SheetHeader({ className, ...props }) {
    return (_jsx("div", { "data-slot": "sheet-header", className: cn('flex flex-col gap-0.5 py-4 px-[var(--overlay-anatomy-body-padding-x)]', className), ...props }));
}
function SheetFooter({ className, ...props }) {
    return (_jsx("div", { "data-slot": "sheet-footer", className: cn('mt-auto flex flex-col gap-[var(--overlay-anatomy-footer-gap)] py-4 px-[var(--overlay-anatomy-body-padding-x)]', className), ...props }));
}
function SheetTitle({ className, ...props }) {
    return (_jsx(SheetPrimitive.Title, { "data-slot": "sheet-title", className: cn('font-heading text-[length:var(--overlay-anatomy-title-font-size)] font-medium text-foreground', className), ...props }));
}
function SheetDescription({ className, ...props }) {
    return (_jsx(SheetPrimitive.Description, { "data-slot": "sheet-description", className: cn('text-sm text-muted-foreground', className), ...props }));
}
export { Sheet, SheetTrigger, SheetClose, SheetOverlay, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription, };
