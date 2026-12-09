/** Page detail fields used by the typed read API. */
export interface PageDetail {
    readonly id?: number;
    readonly name?: string;
    readonly slug?: string;
    readonly markdown?: string;
    readonly raw_html?: string;
    readonly html?: string;
    readonly editor?: string;
    readonly updated_at?: string;
    readonly revision_count?: number;
}

/** Stored page source formats. */
export enum PageSourceFormat {
    Markdown = 'markdown',
    RawHtml = 'raw_html',
    Html = 'html',
}

/** Formats accepted when selecting a page source. */
export enum PageSourceRequest {
    Markdown = 'markdown',
    Raw = 'raw',
    Html = 'html',
}

/** One selected page source. */
export interface PageSource {
    readonly format: PageSourceFormat;
    readonly content: string;
    readonly editor: string;
    readonly fallback: boolean;
}

/**
 * Selects the stored source of a page for reading or editing.
 *
 * Markdown-editor pages expose `markdown`. WYSIWYG pages have no Markdown
 * source, so markdown requests fall back to the stored `raw_html` editor
 * source rather than the rendered `html` view.
 *
 * @param detail - Page detail response.
 * @param requested - Requested source; defaults to markdown.
 * @returns The source, its actual format, and whether a fallback was used.
 */
export function selectPageSource(
    detail: PageDetail,
    requested: PageSourceRequest = PageSourceRequest.Markdown,
): PageSource {
    const editor = typeof detail.editor === 'string' ? detail.editor : '';
    const markdown = typeof detail.markdown === 'string' ? detail.markdown : '';
    const rawHtml = typeof detail.raw_html === 'string' ? detail.raw_html : '';
    const html = typeof detail.html === 'string' ? detail.html : '';

    if (requested === PageSourceRequest.Html) {
        return {
            format: PageSourceFormat.Html,
            content: html || rawHtml || markdown,
            editor,
            fallback: false,
        };
    }
    if (requested === PageSourceRequest.Raw) {
        if (rawHtml) {
            return {
                format: PageSourceFormat.RawHtml,
                content: rawHtml,
                editor,
                fallback: false,
            };
        }
        if (html) {
            return { format: PageSourceFormat.Html, content: html, editor, fallback: true };
        }
        return { format: PageSourceFormat.Markdown, content: markdown, editor, fallback: true };
    }
    if (markdown) {
        return { format: PageSourceFormat.Markdown, content: markdown, editor, fallback: false };
    }
    if (rawHtml) {
        return { format: PageSourceFormat.RawHtml, content: rawHtml, editor, fallback: true };
    }
    if (html) return { format: PageSourceFormat.Html, content: html, editor, fallback: true };
    return { format: PageSourceFormat.Markdown, content: '', editor, fallback: true };
}
