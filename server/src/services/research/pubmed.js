import { fetchJson } from '../../utils/http.js';
import { mapEuropePmcResult } from './metadata.js';

const ESEARCH = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi';
const EUROPEPMC = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search';
// Tìm kiếm chịu được lỗi từng nguồn một phần nên không retry; mỗi fetch bị chặn 12 giây.
const SEARCH_FETCH_TIMEOUT_MS = 12000;

/**
 * Tìm trên PubMed để lấy PMID, sau đó lấy metadata + abstract đầy đủ từ Europe PMC
 * (esummary của PubMed không trả abstract).
 */
export async function searchPubMed(
  query,
  { retmax = 8, yearFrom, yearTo, openAccessOnly = true, signal } = {},
) {
  const params = new URLSearchParams({
    db: 'pubmed',
    term: openAccessOnly ? `(${query}) AND "free full text"[sb]` : query,
    retmode: 'json',
    retmax: String(retmax),
    sort: 'relevance',
  });
  if (yearFrom) params.set('mindate', `${yearFrom}/01/01`);
  if (yearTo) params.set('maxdate', `${yearTo}/12/31`);
  if (yearFrom || yearTo) params.set('datetype', 'pdat');

  const fetchOpts = { timeout: SEARCH_FETCH_TIMEOUT_MS, retries: 0, signal };
  const search = await fetchJson(`${ESEARCH}?${params.toString()}`, fetchOpts);
  const ids = search?.esearchresult?.idlist || [];
  if (!ids.length) return [];

  const emQuery = `(${ids.map((id) => `EXT_ID:${id}`).join(' OR ')}) AND SRC:MED`;
  const url = `${EUROPEPMC}?query=${encodeURIComponent(emQuery)}&format=json&resultType=core&pageSize=${ids.length}`;
  const data = await fetchJson(url, fetchOpts);
  return (data?.resultList?.result || []).map((result) => ({
    ...mapEuropePmcResult(result),
    source: 'pubmed',
  }));
}
