/**
 * AVA — Web Search Bridge (Phase 3 Step 3)
 *
 * Lightweight on-device web fetcher for real-time information retrieval.
 * Called ONLY when the LLM autonomously decides to invoke web_search().
 *
 * Flow:
 *   LLM emits {"tool":"web_search","args":{"query":"cricket result yesterday"}}
 *   → toolExecutor calls webSearch(query)
 *   → snippets injected as observation into Turn 2 prompt
 *   → LLM synthesizes spoken reply {"reply":"India won by 5 wickets."}
 *
 * APIs (in priority order):
 *   1. DuckDuckGo Instant Answer API (free, no key, privacy-first)
 *   2. Wikipedia REST API (for encyclopedic / factual queries)
 *
 * Constraints:
 *   - Timeout: 3000ms hard cap
 *   - Max payload: ~15KB (parse only relevant fields)
 *   - Offline: Returns [] with isOffline flag, LLM answers from memory
 */

export interface SearchResult {
  title: string;
  snippet: string;
  url: string;
  source: string;
  date?: string;
}

export interface SearchResponse {
  results: SearchResult[];
  isOffline: boolean;
  queryMs: number;
}

const DDG_API = 'https://api.duckduckgo.com/?q={QUERY}&format=json&no_redirect=1&no_html=1&skip_disambig=1';
const WIKI_API = 'https://en.wikipedia.org/api/rest_v1/page/summary/{QUERY}';
const TIMEOUT_MS = 3000;

/**
 * Search the web for real-time information.
 * Returns up to 3 text snippets ready to inject into the LLM observation.
 */
export async function webSearch(query: string, maxResults = 3): Promise<SearchResponse> {
  const t0 = Date.now();

  try {
    // Try DuckDuckGo Instant Answer API first
    const ddgResult = await fetchWithTimeout(
      DDG_API.replace('{QUERY}', encodeURIComponent(query)),
      TIMEOUT_MS,
    );

    const results = parseDDGResponse(ddgResult, maxResults);

    // Fallback to Wikipedia if DDG returns no useful content
    if (results.length === 0) {
      const wikiResult = await fetchWithTimeout(
        WIKI_API.replace('{QUERY}', encodeURIComponent(query.split(' ').slice(0, 3).join('_'))),
        TIMEOUT_MS,
      );
      const wikiResults = parseWikiResponse(wikiResult);
      return { results: wikiResults.slice(0, maxResults), isOffline: false, queryMs: Date.now() - t0 };
    }

    return { results, isOffline: false, queryMs: Date.now() - t0 };
  } catch (err: any) {
    // Network error or timeout — return empty with isOffline flag
    return { results: [], isOffline: true, queryMs: Date.now() - t0 };
  }
}

/**
 * Formats search results as a compact multi-line string for Turn 2 LLM injection.
 *
 * Example:
 *   Search Results for "cricket match result yesterday":
 *   • India beat Bangladesh by 5 wickets in T20 (ESPN Cricinfo, 2 hours ago)
 *   • Rohit Sharma scored 72 not out (CricBuzz)
 */
export function formatSearchResultsForLLM(query: string, results: SearchResult[]): string {
  if (results.length === 0) {
    return `[No search results found for "${query}"]`;
  }
  const lines = [`Search Results for "${query}":`];
  for (const r of results) {
    const date = r.date ? ` (${r.date})` : '';
    lines.push(`• ${r.title}: ${r.snippet}${date} — ${r.source}`);
  }
  return lines.join('\n');
}

// ── Internal Parsers ──────────────────────────────────────────────────────────

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'Accept': 'application/json', 'User-Agent': 'AVA-Android/1.0' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function parseDDGResponse(data: any, maxResults: number): SearchResult[] {
  const results: SearchResult[] = [];

  // Abstract (top answer)
  if (data?.AbstractText && data.AbstractText.length > 20) {
    results.push({
      title: data.Heading || 'Answer',
      snippet: data.AbstractText.substring(0, 300),
      url: data.AbstractURL || '',
      source: data.AbstractSource || 'DuckDuckGo',
    });
  }

  // Answer (instant answer for calculations, conversions, etc.)
  if (data?.Answer && data.Answer.length > 3) {
    results.push({
      title: 'Quick Answer',
      snippet: data.Answer,
      url: '',
      source: data.AnswerType || 'DuckDuckGo',
    });
  }

  // RelatedTopics (news / additional results)
  if (Array.isArray(data?.RelatedTopics)) {
    for (const topic of data.RelatedTopics) {
      if (results.length >= maxResults) break;
      if (topic?.Text && topic.Text.length > 10) {
        results.push({
          title: topic.Text.split(' - ')[0]?.substring(0, 80) || 'Result',
          snippet: topic.Text.substring(0, 200),
          url: topic.FirstURL || '',
          source: 'DuckDuckGo',
        });
      }
    }
  }

  return results.slice(0, maxResults);
}

function parseWikiResponse(data: any): SearchResult[] {
  if (!data?.extract || data.extract.length < 20) return [];
  return [{
    title: data.title || 'Wikipedia',
    snippet: data.extract.substring(0, 300),
    url: data.content_urls?.desktop?.page || '',
    source: 'Wikipedia',
  }];
}
