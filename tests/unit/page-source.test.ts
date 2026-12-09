import { describe, expect, it } from 'vitest';
import type { PageDetail } from '../../src/lib/page-source.js';
import { PageSourceRequest, selectPageSource } from '../../src/lib/page-source.js';

describe('selectPageSource', () => {
    it('selects rendered HTML with fallbacks', () => {
        expect(
            selectPageSource(
                { html: '<p>h</p>', raw_html: '<p>r</p>', markdown: 'md' },
                PageSourceRequest.Html,
            ),
        ).toEqual({
            format: 'html',
            content: '<p>h</p>',
            editor: '',
            fallback: false,
        });
        expect(
            selectPageSource({ raw_html: '<p>r</p>', markdown: 'md' }, PageSourceRequest.Html)
                .content,
        ).toBe('<p>r</p>');
        expect(selectPageSource({ markdown: 'md' }, PageSourceRequest.Html).content).toBe('md');
    });

    it('selects raw HTML with fallbacks', () => {
        const detail = {
            editor: 'wysiwyg',
            markdown: 'md',
            raw_html: '<p>r</p>',
            html: '<p>h</p>',
        };
        expect(selectPageSource(detail, PageSourceRequest.Raw)).toEqual({
            format: 'raw_html',
            content: '<p>r</p>',
            editor: 'wysiwyg',
            fallback: false,
        });
        expect(selectPageSource({ html: '<p>h</p>' }, PageSourceRequest.Raw)).toMatchObject({
            format: 'html',
            fallback: true,
        });
        expect(selectPageSource({ markdown: 'md' }, PageSourceRequest.Raw)).toMatchObject({
            format: 'markdown',
            content: 'md',
            fallback: true,
        });
    });

    it('prefers markdown and falls back to stored HTML', () => {
        expect(selectPageSource({ markdown: 'md', raw_html: '<p>r</p>' })).toMatchObject({
            format: 'markdown',
            content: 'md',
            fallback: false,
        });
        expect(selectPageSource({ raw_html: '<p>r</p>' })).toMatchObject({
            format: 'raw_html',
            content: '<p>r</p>',
            fallback: true,
        });
        expect(selectPageSource({ html: '<p>h</p>' })).toMatchObject({
            format: 'html',
            content: '<p>h</p>',
            fallback: true,
        });
        expect(selectPageSource({})).toMatchObject({
            format: 'markdown',
            content: '',
            fallback: true,
        });
    });

    it('normalizes non-string fields', () => {
        // Simulate a malformed API response; the guards must normalize non-string fields.
        const malformed = {
            editor: 1,
            markdown: 2,
            raw_html: 3,
            html: 4,
        } as unknown as PageDetail;
        expect(selectPageSource(malformed)).toEqual({
            format: 'markdown',
            content: '',
            editor: '',
            fallback: true,
        });
    });
});
