import https from 'node:https';

const [owner, repo] = process.argv.slice(2, 4);
if (!owner || !repo) {
  console.error('Usage: node fetch-readme.mjs <owner> <repo>');
  process.exit(1);
}

function get(url) {
  return new Promise((resolve) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    }).on('error', e => resolve({ status: 0, body: String(e) }));
  });
}

for (const branch of ['main', 'master', 'develop']) {
  const url = 'https://raw.githubusercontent.com/' + owner + '/' + repo + '/' + branch + '/README.md';
  const r = await get(url);
  console.log('branch', branch, 'status', r.status);
  if (r.status === 200) {
    console.log(r.body.slice(0, 4000));
    break;
  }
}
