/** MIT License
 * 
 * Copyright (c) 2027 Dasutein
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software 
 * and associated documentation files (the "Software"), to deal in the Software without restriction, 
 * including without limitation the rights to use, copy, modify, merge, publish, distribute, 
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software 
 * is furnished to do so, subject to the following conditions:
 * 
 * See more: https://github.com/ddasutein/AutoRename/blob/master/LICENSE
 * 
 */

// Content script - injects download options into X's custom context menu
(() => {

    'use strict';


    /**
     * These are the context menus to inject on the X homepage.
     * 
     * Label should follow the current setup with the standard context menu
     * 
     * Action should follow the equivalent IDs setup in SaveAsEventHandle.js. 
     * Look for the const called "ContextMenuID"
     * 
     */
    const MENU_ITEMS = [
        { label: chrome.i18n.getMessage("context_menu_save_image_as"), action: 'saveImage' },
        { label: chrome.i18n.getMessage("context_menu_save_prefix_image_as"), action: 'saveImageWithCustomPrefix' },
        { label: chrome.i18n.getMessage("common_add_to_download_queue"), action: 'downloadqueue' },
        { label: chrome.i18n.getMessage("context_menu_view_original_image"), action: 'viewOriginalImage' },
    ];

    const INJECTED_ATTR = 'data-x-dl-injected';
    const TOKEN_TTL_MS = 2500;

    const SEL = {
        XContentMenuTrigger: '[data-slot="xds-context-menu-trigger"]',
        menu: '[role="menu"][data-slot="xds-menu-content"]',
        menuItem: '[role="menuitem"][data-slot="xds-menu-item"]',
        itemList: ':scope > div[class*="overflow-y-auto"]'
    };

    let pending = null;

    function getTweetInfo(element) {

        if (!(element instanceof Element)) return null;

        const article = element.closest('article[data-testid="tweet"], article');
        if (!article) {
            const m = location.pathname.match(/\/([A-Za-z0-9_]+)\/status\/(\d+)/);
            return m ? { username: m[1], tweetId: m[2] } : null;
        }

        const statusLink = article.querySelector('a[href*="/status/"]')
            || article.querySelector('time')?.closest('a');

        if (!statusLink) {
            const m = location.pathname.match(/\/([A-Za-z0-9_]+)\/status\/(\d+)/);
            return m ? { username: m[1], tweetId: m[2] } : null;
        }

        const href = statusLink.getAttribute('href') || statusLink.href || '';
        const match = href.match(/\/([A-Za-z0-9_]+)\/status\/(\d+)/);

        if (match) {
            return { username: match[1], tweetId: match[2] };
        }

        const loc = location.pathname.match(/\/([A-Za-z0-9_]+)\/status\/(\d+)/);
        return loc ? { username: loc[1], tweetId: loc[2] } : null;
    }

    function getMediaFromEvent(e) {
        console.log("getMediaFromEvent func")
        const target = e.target instanceof Element ? e.target : null;
        console.log(target)
        if (!target) return null;

        let mediaUrl = null;

        const trigger = target.closest(SEL.XContentMenuTrigger);

        if (trigger) {
            const img = trigger.querySelector('img');
            if (img) {
                const src = img.currentSrc || img.src;

                mediaUrl = src;
            }

        }

        if (!mediaUrl) return null;

        const tweet = getTweetInfo(target);

        return {
            url: mediaUrl,
            username: tweet?.username || null,
            tweetId: tweet?.tweetId || null
        };
    }

    document.addEventListener('contextmenu', (e) => {
        console.log('context mneu context added')
        const media = getMediaFromEvent(e);
        pending = media ? { ...media, at: Date.now() } : null;
    }, true);

    function peekToken() {
        if (pending && Date.now() - pending.at > TOKEN_TTL_MS) {
            pending = null;
        }
        return pending;
    }

    function closeMenu(menu) {
        if (!menu) return;
        menu.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            keyCode: 27,
            which: 27,
            bubbles: true,
            cancelable: true
        }));
    }

    function pickTemplate(list) {
        for (const item of list.querySelectorAll(SEL.menuItem)) {
            if (item.hasAttribute(INJECTED_ATTR)) continue;
            if (!item.hasAttribute('aria-haspopup') && !item.hasAttribute('aria-expanded')) {
                return item;
            }
        }
        return list.querySelector(SEL.menuItem);
    }

    function createDivider(templateList) {
        // Try to clone an existing separator from the menu
        const existing = templateList.querySelector(
            '[role="separator"], [data-slot*="separator"], [class*="separator"], hr'
        );
        if (existing) {
            const divider = existing.cloneNode(true);
            divider.setAttribute(INJECTED_ATTR, 'true');
            return divider;
        }

        // Fallback: simple visual divider
        const divider = document.createElement('div');
        divider.setAttribute(INJECTED_ATTR, 'true');
        divider.setAttribute('role', 'separator');
        Object.assign(divider.style, {
            height: '1px',
            margin: '4px 0',
            background: 'var(--border-color, rgba(127,127,127,0.3))',
            pointerEvents: 'none'
        });
        return divider;
    }

    function buildMenuItem(template, media, itemConfig) {

        const item = template.cloneNode(true);
        item.setAttribute(INJECTED_ATTR, 'true');
        item.id = `x-dl-menu-item-${itemConfig.action}`;

        ['data-popup-open', 'data-disabled', 'data-highlighted',
            'aria-haspopup', 'aria-expanded', 'aria-controls'].forEach(attr => {
            item.removeAttribute(attr);
        });
        item.setAttribute('tabindex', '-1');

        // Remove any icons (svg, img, or icon containers)
        item.querySelectorAll('svg, img, [class*="icon"], [data-icon]').forEach(el => el.remove());

        // Update label
        const labelEl = item.querySelector('div') || item.querySelector('span:not([class*="icon"])');
        if (labelEl) {
            labelEl.textContent = itemConfig.label;
        } else {
            item.textContent = itemConfig.label;
        }

        const setHighlighted = (on) => {
            if (on) item.setAttribute('data-highlighted', '');
            else item.removeAttribute('data-highlighted');
            item.setAttribute('tabindex', on ? '0' : '-1');
        };
        item.addEventListener('pointerenter', () => setHighlighted(true));
        item.addEventListener('pointerleave', () => setHighlighted(false));

        item.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            chrome.runtime.sendMessage({
            action: itemConfig.action,
            url: media.url,
            username: media.username,
            tweetId: media.tweetId
            });
            closeMenu(item.closest(SEL.menu));
        });

        return item;
    }

    function injectToXContextMenu(menuEl) {

        const token = peekToken();
        console.log(token)
        if (!token) return;

        const list = menuEl.querySelector(SEL.itemList);
        if (!list || list.querySelector(`[${INJECTED_ATTR}]`)) return;

        const template = pickTemplate(list);
        if (!template) return;

        // Add divider before our items (separating from X's native items)
        const divider = createDivider(list);
        list.appendChild(divider);

        // Inject all menu items
        for (const itemConfig of MENU_ITEMS) {
            const newItem = buildMenuItem(template, token, itemConfig);
            list.appendChild(newItem);
        }

        pending = null; // consume
    }

    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType !== Node.ELEMENT_NODE) continue;
                if (node.matches?.(SEL.menu)) {
                    injectToXContextMenu(node);
                } else {
                    node.querySelectorAll?.(SEL.menu).forEach(injectToXContextMenu);
                }
            }
        }
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    console.log('[AutoRename] X Content Script Loaded Successfully')
})();