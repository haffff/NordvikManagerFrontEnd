import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as Dockable from '@hlorenzi/react-dockable';
import { CacheProvider } from '@emotion/react';
import createCache from '@emotion/cache';
import { EnvironmentProvider } from '@chakra-ui/react';
import { mirrorGameCss } from '../../../helpers/popoutGameCss';
import { makePanelContentContext } from '../../../helpers/panelContentContext';
import { Toaster } from '../../ui/toaster';

// layoutPanel.rect tracks the actual OS window dimensions so canvas-based panels
// (e.g. Battlemap) can size themselves correctly.
// `win` is the popped-out OS window (React state, may still be null on the very
// first render before window.open() resolves). setTitle updates its actual
// document.title live — panels like CardPanel call ctx.setTitle() on every
// render, so leaving this a no-op froze the title at whatever the *first*
// pop-out click captured, with no way to correct or update it afterward.
function makeContentContext(w, h, contentId, win) {
    return makePanelContentContext({
        w,
        h,
        contentId,
        setTitle: (title) => {
            if (title && win && !win.closed) {
                win.document.title = title;
            }
        },
    });
}

// A <style> tag's CSS. In a production build emotion (Chakra) writes its rules with
// insertRule, which leaves the tag's text empty: read the rules themselves then.
function styleText(style) {
    if (style.textContent) return style.textContent;
    try {
        return Array.from(style.sheet?.cssRules ?? []).map(rule => rule.cssText).join('\n');
    } catch {
        return '';
    }
}

/**
 * Renders `children` into a real browser OS window via ReactDOM.createPortal.
 *
 * Because the portal stays in the same React tree, all contexts
 * (WebSocket, permissions, Chakra theme, game state) are fully available
 * inside the new window without any extra wiring.
 *
 * Props:
 *   children  – content to render in the new window
 *   title     – window title bar text
 *   onClose   – called when the OS window is closed by the user
 */
export const BrowserWindowPortal = ({ children, title = 'Panel', contentId, onClose }) => {
    const [windowRef, setWindowRef] = React.useState(null);
    const [mountNode, setMountNode] = React.useState(null);
    // The window's own emotion cache: Chakra's styles for what's rendered here are
    // written into the window's <head>. The app's cache writes into the main page, with
    // insertRule in a production build, which the <style> copying below can't follow.
    const [styleCache, setStyleCache] = React.useState(null);
    const [winSize, setWinSize] = React.useState({ w: 800, h: 600 });
    const observerRef = React.useRef(null);
    const closedByUs = React.useRef(false);

    React.useEffect(() => {
        const newWin = window.open(
            '',
            `nm_panel_${Date.now()}`,
            'width=800,height=600,menubar=no,toolbar=no,location=no,status=no'
        );

        if (!newWin) {
            console.error('[BrowserWindowPortal] window.open was blocked by the browser.');
            onClose?.();
            return;
        }

        // Write a minimal HTML skeleton so the document is ready to accept portals.
        // Title is left empty here and set via the `.title` property right after
        // (not interpolated into this markup), so a title containing `<`/`&` is
        // always treated as plain text rather than parsed as HTML.
        newWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title></title></head><body style="margin:0;padding:0;width:100vw;height:100vh;overflow:hidden;background:var(--nordvik-background-color, #1e1e1e);"></body></html>`);
        newWin.document.close();
        newWin.document.title = title;

        // ── Copy <html> element attributes (Chakra theme, color-mode class) ───────
        const syncHtmlAttrs = () => {
            const srcHtml = document.documentElement;
            const dstHtml = newWin.document.documentElement;
            Array.from(srcHtml.attributes).forEach(attr => {
                dstHtml.setAttribute(attr.name, attr.value);
            });
        };
        syncHtmlAttrs();

        // Watch for attribute changes on the main <html> element (e.g. theme toggle)
        const htmlObserver = new MutationObserver(syncHtmlAttrs);
        htmlObserver.observe(document.documentElement, { attributes: true });

        // ── Copy all existing stylesheets ───────────────────────────────────────
        const copyStyles = (sourceDoc, targetDoc) => {
            // <link rel="stylesheet">
            Array.from(sourceDoc.querySelectorAll('link[rel="stylesheet"]')).forEach(link => {
                const newLink = targetDoc.createElement('link');
                newLink.rel = 'stylesheet';
                newLink.href = link.href;
                targetDoc.head.appendChild(newLink);
            });
            // <style> — inline styles, Chakra CSS variables, styled-components
            Array.from(sourceDoc.querySelectorAll('style')).forEach(style => {
                const newStyle = targetDoc.createElement('style');
                newStyle.textContent = styleText(style);
                targetDoc.head.appendChild(newStyle);
            });
        };

        copyStyles(document, newWin.document);

        // The game's custom CSS (themes) is in the main document's adoptedStyleSheets,
        // which the <style>/<link> copying above doesn't reach.
        const disposeGameCss = mirrorGameCss(newWin);

        // ── Sync future style injections ────────────────────────────────────────
        // Vite, styled-components, and Chakra all inject <style> tags dynamically.
        const observer = new MutationObserver(mutations => {
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (node.nodeName === 'STYLE') {
                        const newStyle = newWin.document.createElement('style');
                        newStyle.textContent = node.textContent;
                        newWin.document.head.appendChild(newStyle);
                    } else if (node.nodeName === 'LINK' && node.rel === 'stylesheet') {
                        const newLink = newWin.document.createElement('link');
                        newLink.rel = 'stylesheet';
                        newLink.href = node.href;
                        newWin.document.head.appendChild(newLink);
                    }
                });
            });
        });
        observer.observe(document.head, { childList: true });
        observerRef.current = observer;

        // ── Handle the OS window closing ────────────────────────────────────────
        const handleUnload = () => {
            if (!closedByUs.current) {
                onClose?.();
            }
        };
        newWin.addEventListener('beforeunload', handleUnload);

        setWindowRef(newWin);
        setStyleCache(createCache({ key: 'nm-popout', container: newWin.document.head }));
        setMountNode(newWin.document.body);
        setWinSize({ w: newWin.innerWidth, h: newWin.innerHeight });

        return () => {
            observer.disconnect();
            htmlObserver.disconnect();
            disposeGameCss();
            newWin.removeEventListener('beforeunload', handleUnload);
            closedByUs.current = true;
            if (!newWin.closed) {
                // Show a "game disconnected" overlay instead of abruptly closing
                // (happens when the main app window is navigated away or closed)
                try {
                    const overlay = newWin.document.createElement('div');
                    overlay.style.cssText = [
                        'position:fixed', 'top:0', 'left:0', 'right:0', 'bottom:0',
                        'background:rgba(0,0,0,0.85)',
                        'display:flex', 'flex-direction:column',
                        'align-items:center', 'justify-content:center',
                        'z-index:99999',
                        'color:#fff', 'font-family:sans-serif', 'text-align:center',
                        'gap:12px',
                    ].join(';');
                    overlay.innerHTML = `
                        <div style="font-size:48px">⚠</div>
                        <div style="font-size:22px;font-weight:bold">Main game window closed</div>
                        <div style="font-size:14px;color:#aaa">The main game tab was closed or navigated away.<br/>You can close this window.</div>
                    `;
                    newWin.document.body.appendChild(overlay);
                } catch (_) {
                    newWin.close();
                }
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Track OS window resize so canvas panels (e.g. Battlemap) size correctly
    React.useEffect(() => {
        if (!windowRef) return;
        const handleResize = () => setWinSize({ w: windowRef.innerWidth, h: windowRef.innerHeight });
        windowRef.addEventListener('resize', handleResize);
        return () => windowRef.removeEventListener('resize', handleResize);
    }, [windowRef]);

    // Update window title when the `title` prop changes (e.g. the panel owner
    // renames it) — separate from ctx.setTitle() above, which lets content
    // *inside* the portal (e.g. CardPanel) update the title on its own.
    React.useEffect(() => {
        if (windowRef && !windowRef.closed) {
            windowRef.document.title = title;
        }
    }, [title, windowRef]);

    // The document Chakra's menus and dialogs mount on, and listen to; it's the main
    // page's unless told otherwise. Stable, so they don't re-render with every resize.
    const getPopoutDocument = React.useCallback(() => windowRef?.document, [windowRef]);

    if (!mountNode) return null;

    return ReactDOM.createPortal(
        React.createElement(CacheProvider, { value: styleCache },
            React.createElement(EnvironmentProvider, { value: getPopoutDocument },
                React.createElement(Dockable.ContentContext.Provider, { value: makeContentContext(winSize.w, winSize.h, contentId, windowRef) },
                    React.createElement('div', {
                        style: { width: '100vw', height: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }
                    }, children)
                ),
                // Notices (toasts) shown while this window is in front: the main window's
                // Toaster renders into the main page, out of sight. Same store, so a toast
                // shows in both, and closing it in one closes it in both.
                React.createElement(Toaster)
            )
        ),
        mountNode
    );
};

export default BrowserWindowPortal;
