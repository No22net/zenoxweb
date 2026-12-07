// QA route sweep for the three Zenox surfaces.
// Usage: node qa-crawl.mjs
const sites = [
  {
    name: 'main',
    base: 'http://127.0.0.1:3000',
    paths: [
      '/', '/services', '/ideas', '/platform', '/consultation', '/faq', '/contact',
      '/blog', '/privacy', '/terms',
      '/blog/site-builder-vs-custom', '/blog/build-ecommerce-site', '/blog/resume-website-guide',
      '/ideas/boutique-shop', '/ideas/cafe-rest-logo', '/ideas/winter-sale-banners',
      '/ideas/clinic-automation', '/ideas/aria-corporate', '/ideas/restaurant-bot',
      '/login', '/register', '/forgot-password', '/support',
      '/account', '/account/projects', '/account/tickets', '/account/control',
      '/api/health', '/robots.txt', '/sitemap.xml', '/zenox-site.json',
      '/id/openid-configuration',
    ],
  },
  {
    name: 'control',
    base: 'http://127.0.0.1:4000',
    paths: [
      '/', '/auth', '/portal', '/dashboard', '/sites', '/customers', '/deploy',
      '/incidents', '/seo', '/security', '/backups', '/admin', '/admin/analytics',
      '/api/healthz', '/robots.txt', '/sitemap.xml',
    ],
  },
  {
    name: 'crm',
    base: 'http://127.0.0.1:3200',
    paths: [
      '/', '/login', '/signup', '/forgot', '/help', '/portal', '/app', '/app/contacts',
      '/app/deals', '/app/tasks', '/app/tickets', '/app/projects', '/app/settings',
      '/api/health', '/robots.txt', '/sitemap.xml',
    ],
  },
];

const errorMarkers = ['Application error', 'Internal Server Error', 'Unhandled Runtime Error'];

let failures = 0;
for (const site of sites) {
  console.log(`\n### ${site.name} (${site.base})`);
  for (const path of site.paths) {
    const url = site.base + path;
    const started = Date.now();
    let status = 0;
    let body = '';
    try {
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
      status = res.status;
      const type = res.headers.get('content-type') || '';
      if (type.includes('text/html') || type.includes('json')) body = await res.text();
    } catch (error) {
      console.log(`ERR   ${path}  ${error.message}`);
      failures++;
      continue;
    }
    const marker = errorMarkers.find((entry) => body.includes(entry));
    const titleMissing = path !== '/robots.txt' && path !== '/sitemap.xml' && body.includes('<title>404') ;
    const expect = path.includes('api') || path === '/robots.txt' || path === '/sitemap.xml' || path === '/zenox-site.json'
      ? null
      : site.name === 'main'
        ? [200, 307, 308]
        : site.name === 'control'
          ? [200, 307, 308]
          : [200, 307, 308];
    const bad = marker || titleMissing || (expect ? !expect.includes(status) : status >= 500);
    if (bad) failures++;
    console.log(`${bad ? 'FAIL' : 'ok  '}  ${String(status).padEnd(4)} ${String(Date.now() - started).padStart(5)}ms  ${path}${marker ? '  << ' + marker : ''}`);
  }
}

console.log(`\n${failures === 0 ? 'PASS' : 'FAILURES: ' + failures}`);
process.exit(failures === 0 ? 0 : 1);
