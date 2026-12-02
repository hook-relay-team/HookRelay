import { createHighlighterCore, type HighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import githubDark from 'shiki/themes/github-dark-high-contrast.mjs';
import githubLight from 'shiki/themes/github-light-high-contrast.mjs';
import bash from 'shiki/langs/bash.mjs';
import go from 'shiki/langs/go.mjs';
import javascript from 'shiki/langs/javascript.mjs';
import json from 'shiki/langs/json.mjs';
import python from 'shiki/langs/python.mjs';
import typescript from 'shiki/langs/typescript.mjs';

// Loaded lazily (dynamic import from CodeBlock) so the highlighter stays out of the main bundle.
export type CodeLanguage = 'bash' | 'go' | 'javascript' | 'json' | 'python' | 'typescript' | 'text';

let highlighter: Promise<HighlighterCore> | undefined;
const get = () =>
  (highlighter ??= createHighlighterCore({
    themes: [githubLight, githubDark],
    langs: [bash, go, javascript, json, python, typescript],
    engine: createJavaScriptRegexEngine(),
  }));

/** Returns HTML with `--shiki-light` / `--shiki-dark` CSS variables on each token. */
export async function highlight(code: string, lang: CodeLanguage): Promise<string> {
  const h = await get();
  return h.codeToHtml(code, {
    lang: lang === 'text' ? 'text' : lang,
    themes: { light: 'github-light-high-contrast', dark: 'github-dark-high-contrast' },
    defaultColor: false,
  });
}
