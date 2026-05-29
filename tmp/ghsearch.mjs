import https from 'node:https';

const queries = process.argv.slice(2);
if (queries.length === 0) {
  console.error('Usage: node ghsearch.mjs <query>...');
  process.exit(1);
}

function fetch(q) {
  return new Promise((resolve, reject) => {
    const url = 'https://github.com/search?q=' + encodeURIComponent(q) + '&type=repositories';
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => resolve(d));
    }).on('error', reject);
  });
}

function clean(s) {
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

for (const q of queries) {
  const html = await fetch(q);
  const blocks = html.split('<div class="Result-module__Result__Up5vk">').slice(1);
  console.log('QUERY:', q);
  let n = 0;
  for (const block of blocks) {
    const m = block.match(/href="\/(?!search|topics|login|signup|orgs|features|issues|pulls|discussions|settings|marketplace|sponsors|collections)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)"/);
    if (!m) continue;
    const repo = m[1];
    if (repo.includes('/stargazers') || repo.includes('/topics/') || repo.includes('/blob/')) continue;
    const d = block.match(/<div class="Content-module__Content__mHmep">([\s\S]*?)<\/div>/);
    const desc = d ? clean(d[1]) : '';
    const stars = block.match(/aria-label="([0-9,]+) stars"/);
    const archived = /Public archive/.test(block) ? ' [archived]' : '';
    console.log(`- ${repo}${archived}${stars ? ` ★${stars[1]}` : ''} :: ${desc}`);
    if (++n >= 8) break;
  }
  console.log('');
}
