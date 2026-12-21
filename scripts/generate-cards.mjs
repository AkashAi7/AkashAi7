// Generates self-hosted SVG cards for the profile README so the page never
// depends on third-party card services that rate-limit or go offline.
import { mkdir, writeFile } from "node:fs/promises";

const LOGIN = process.env.PROFILE_LOGIN || "AkashAi7";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const OUT = new URL("../assets/", import.meta.url);

const FEATURED = [
  "stenographer-mode",
  "token-optimization-simulator",
  "CloudQuote",
  "copilot-billing-observatory",
  "jev-vs-llm-benchmark",
  "github-pixel-squad-flow",
  "SRE-Agent-Recipes",
  "anti-ai-slop",
];

// Vendored dependencies and forked upstream code (committed node_modules, venvs,
// bundled OSS apps) otherwise dominate byte counts and misrepresent the profile.
// Capping each repo's contribution per language measures breadth of use, not bulk.
const LANG_BYTES_CAP_PER_REPO = 350 * 1024;

const T = {
  bg: "#0D1117",
  border: "#21262D",
  title: "#58A6FF",
  accent: "#8957E6",
  text: "#C9D1D9",
  muted: "#8B949E",
  star: "#E3B341",
};

const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));

const kfmt = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n));

function wrap(text, maxChars, maxLines) {
  const source = String(text || "");
  const words = source.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  let used = 0;
  for (const w of words) {
    if (!cur.length) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      used += cur.length;
      cur = w;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && cur) {
    lines.push(cur);
    used += cur.length;
    cur = "";
  }
  if (lines.length === maxLines && (cur.length || used < source.replace(/\s+/g, " ").length - 1)) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/[\s.,;:]+$/, "") + "\u2026";
  }
  return lines;
}

async function gql(query, variables, attempt = 1) {
  const MAX_ATTEMPTS = 4;
  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `bearer ${TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "profile-card-generator",
      },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status >= 500 || res.status === 429) throw new Error(`GraphQL HTTP ${res.status}`);
    if (!res.ok) throw Object.assign(new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`), { fatal: true });
    const json = await res.json();
    if (json.errors) throw Object.assign(new Error(`GraphQL: ${JSON.stringify(json.errors)}`), { fatal: true });
    return json.data;
  } catch (err) {
    if (err.fatal || attempt >= MAX_ATTEMPTS) throw err;
    const backoff = 1000 * 2 ** (attempt - 1);
    console.warn(`request failed (${err.message}); retry ${attempt}/${MAX_ATTEMPTS - 1} in ${backoff}ms`);
    await new Promise((r) => setTimeout(r, backoff));
    return gql(query, variables, attempt + 1);
  }
}

const REPO_PAGE = `
  repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
    totalCount
    pageInfo { hasNextPage endCursor }
    nodes {
      stargazerCount
      forkCount
      languages(first: 12, orderBy: { field: SIZE, direction: DESC }) {
        edges { size node { name color } }
      }
    }
  }`;

async function fetchAll() {
  const base = await gql(
    `query($login: String!, $cursor: String) {
      user(login: $login) {
        name
        contributionsCollection {
          totalCommitContributions
          restrictedContributionsCount
          totalPullRequestContributions
          totalPullRequestReviewContributions
        }
        ${REPO_PAGE}
      }
    }`,
    { login: LOGIN, cursor: null }
  );

  const user = base.user;
  const repos = [...user.repositories.nodes];
  let page = user.repositories.pageInfo;
  while (page.hasNextPage) {
    const next = await gql(
      `query($login: String!, $cursor: String) { user(login: $login) { ${REPO_PAGE} } }`,
      { login: LOGIN, cursor: page.endCursor }
    );
    repos.push(...next.user.repositories.nodes);
    page = next.user.repositories.pageInfo;
  }

  const selection = FEATURED.map(
    (r, i) => `f${i}: repository(owner: $login, name: "${r}") { name description stargazerCount forkCount primaryLanguage { name color } }`
  ).join("\n    ");
  const featured = await gql(`query($login: String!) { ${selection} }`, { login: LOGIN });

  return { user, repos, featured };
}

function spacewalk(title) {
  return `  <defs>
    <linearGradient id="suit" x2=".7" y2="1">
      <stop stop-color="#defff8"/><stop offset=".45" stop-color="#f5faff"/>
      <stop offset=".46" stop-color="#c3dbff"/><stop offset="1" stop-color="#7897df"/>
    </linearGradient>
    <linearGradient id="visor" x2=".3" y2="1">
      <stop stop-color="#39e9c1"/><stop offset=".38" stop-color="#12648c"/>
      <stop offset=".8" stop-color="#121d54"/><stop offset="1" stop-color="#504ac5"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop stop-color="#48ffc0" stop-opacity=".55"/><stop offset="1" stop-color="#09ecaf" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <g font-family="'Segoe UI', Ubuntu, Arial, sans-serif">
    <use href="#clover" transform="translate(78 72) rotate(-15) scale(.46)"/>
    <text x="108" y="79" fill="#72f8ce" font-family="monospace" font-size="19" letter-spacing="2">@${esc(LOGIN)}</text>
    <text x="60" y="155" fill="#f5faff" font-size="66" font-weight="800">${esc(title)}</text>
    <text x="64" y="197" fill="#c2dcff" font-size="22" letter-spacing="2">CLOUD &amp; AI SOLUTION ENGINEER</text>
  </g>
  <g class="float">
    <path d="M819 160 C954 242 843 93 1020 140" fill="none" stroke="#93adf8" stroke-width="4"/>
    <g transform="translate(762 84) rotate(-20) scale(1.08)" stroke="#142451" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="url(#suit)">
      <rect x="9" y="29" width="43" height="71" rx="10" fill="#7c96dd"/>
      <path d="M42 42v17m0 9v7" stroke="#b5ceff" stroke-width="5"/>
      <path d="M-30 84 Q-57 88 -58 104 L-60 135 H-31 L-28 115 L5 107 L15 134 L42 123 L31 88Z"/>
      <path d="M-59 119l27 2m44 4 26-10" stroke="#405b9f" stroke-width="7"/>
      <path d="M-60 131h30v15h-44v-6q0-9 14-9Zm74 0 28-11 6 14-38 15q-7-12 4-18Z"/>
      <path d="M-73 143h42m42 3 35-14" stroke-width="6"/>
      <path d="M-22 48Q-40 42 -56 49L-78 22L-99 40Q-75 83 -55 79L-24 75Z"/>
      <path d="M-55 50l-7 14m20-17 2 28M-87 30l19 24" fill="none" stroke="#5374b5" stroke-width="5"/>
      <path d="M-79 27l-6-17q-4-6-8 0l1 7-17-15q-6-3-7 4l9 12-11-6q-7 0-4 7l13 14 12 6Z"/>
      <path d="M-97 39l18-14" stroke="#15dcb0" stroke-width="6"/>
      <path d="M-34 38Q0 30 30 42L33 88Q13 106 -33 91Z"/>
      <path d="M-32 86Q6 94 30 83" fill="none" stroke-width="7"/>
      <rect x="-25" y="51" width="35" height="25" rx="5" fill="#314c89"/>
      <path d="M-18 59H3" stroke="#63ffcb" stroke-width="4"/>
      <path d="M-18 68h3m6 0h3" stroke="white"/>
      <path d="M23 45Q38 33 52 57L66 84L43 97L26 76Q13 56 23 45Z"/>
      <path d="M46 95l2 11q4 6 8 0l1-5 5 8q9 4 11-7l-9-17Z"/>
      <path d="M41 91l22-12" stroke="#405b9f" stroke-width="7"/>
      <use href="#clover" transform="translate(37 59) scale(.28)" stroke="none"/>
      <ellipse cy="38" rx="34" ry="10" fill="#405b9f"/>
      <circle r="46"/>
      <rect x="36" y="-10" width="14" height="29" rx="6" fill="#91b6f8"/>
      <path d="M-43-5Q-42-32-9-32Q25-32 28-7Q31 28-5 30Q-43 30-43-5Z" fill="url(#visor)" stroke-width="5"/>
      <path d="M-34-9Q-30-22-13-23" fill="none" stroke="#dcfffb" stroke-width="5"/>
      <path d="M-24 19Q-1 7 20 14Q3 32-24 19Z" fill="#68caff" stroke="none"/>
      <use href="#spark" transform="translate(8 -10)" stroke="none"/>
    </g>
  </g>
  <g class="drift">
    <circle cx="634" cy="72" r="85" fill="url(#glow)"/>
    <use href="#clover" transform="translate(634 72) rotate(-18) scale(1.12)"/>
    <use href="#spark" x="594" y="88"/><use href="#spark" x="667" y="37"/>
  </g>`;
}

function banner(title) {
  const height = title ? 300 : 140;
  const subject = title ? spacewalk(title) : `  <g transform="translate(480 24)">
    <path d="M0 108V0" stroke="#d0edff" stroke-width="4"/>
    <path d="M2 4Q19-3 36 3T72 3V52Q54 59 36 52T2 53Z" fill="#10234b" stroke="#85d3ff" stroke-width="2"/>
    <use href="#clover" transform="translate(37 26) rotate(-12) scale(.57)"/>
  </g>`;

  // Move each layer by one pattern tile so the parallax loops without a jump.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="${height}" viewBox="0 0 1000 ${height}" role="img">
  <title>${title ? `${esc(title)} — Cloud &amp; AI Solution Engineer` : "Four-leaf clover flag beneath Jupiter"}</title>
  <style>
    @keyframes pan { to { transform: translateX(-500px); } }
    @keyframes float { to { transform: translateY(-9px); } }
    @media (prefers-reduced-motion: no-preference) {
      .stars { animation: pan 160s linear infinite; }
      .peaks { animation: pan 54s linear infinite; }
      .rocks { animation: pan 24s linear infinite; }
      .float { animation: float 4s ease-in-out infinite alternate; }
      .drift { animation: float 2.8s ease-in-out infinite alternate; }
    }
  </style>
  <defs>
    <radialGradient id="sky" cx="${title ? ".76" : ".5"}" cy="1" r=".86">
      <stop stop-color="#64f6e5"/><stop offset=".28" stop-color="#3263bc"/>
      <stop offset=".55" stop-color="#202766"/><stop offset="1" stop-color="#080f29"/>
    </radialGradient>
    <clipPath id="disc"><circle r="46"/></clipPath>
    <radialGradient id="shadow" cx=".3" cy=".26" r=".78">
      <stop stop-color="#fff4c8" stop-opacity=".5"/><stop offset=".5" stop-color="#fff4c8" stop-opacity="0"/>
      <stop offset=".84" stop-color="#57284d" stop-opacity=".32"/><stop offset="1" stop-color="#0b1644" stop-opacity=".88"/>
    </radialGradient>
    <g id="leaf">
      <path d="M0 0C-3-9-21-20-11-29Q-4-34 0-25Q4-34 11-29C21-20 3-9 0 0Z" fill="#50f1a1"/>
      <path d="M0 0V-25Q4-34 11-29C21-20 3-9 0 0Z" fill="#0ac991"/>
    </g>
    <g id="clover">
      <path d="M0 0Q16 13 16 35" fill="none" stroke="#50f1a1" stroke-width="4" stroke-linecap="round"/>
      <use href="#leaf"/><use href="#leaf" transform="rotate(90)"/>
      <use href="#leaf" transform="rotate(180)"/><use href="#leaf" transform="rotate(270)"/>
    </g>
    <path id="spark" d="M0-8L1.5-1.5 7 0 1.5 1.5 0 8-1.5 1.5-7 0-1.5-1.5Z" fill="#e4ffff"/>
    <pattern id="stars" width="500" height="180" patternUnits="userSpaceOnUse">
      <path d="M17 36h1m43 97h1m24-112h1m32 71h1m55-40h1m50 94h1m17-57h1m19-66h1m50 45h1m4 53h1m68-100h1m22 84h1m45-54h1m23 94h1" stroke="#afcaff" stroke-width="2" stroke-linecap="round" opacity=".55"/>
      <circle cx="155" cy="128" r="1.6" fill="#c2fff6"/><circle cx="365" cy="88" r="1.8" fill="#fff"/>
      <use href="#spark" transform="translate(45 77) scale(.55)"/><use href="#spark" x="295" y="34"/>
    </pattern>
    <pattern id="peaks" width="500" height="80" patternUnits="userSpaceOnUse">
      <path d="M0 43L64 20 89 27 147 5 208 36 241 33 314 52 392 13 432 34 452 27 500 43V80H0Z" fill="#394c9b"/>
      <path d="M0 43L64 20 40 36ZM89 27L147 5 124 26 130 19 68 44ZM314 52L392 13 364 40 373 29Z" fill="#7eabed"/>
      <path d="M0 62L110 39 145 49 225 27 318 63 427 40 500 62V80H0Z" fill="#202e6d"/>
    </pattern>
    <pattern id="rocks" width="500" height="50" patternUnits="userSpaceOnUse">
      <path d="M0 22L54 17 86 22 169 6 216 16 245 14 319 34 392 23 402 15 414 16 437 6 500 22V50H0Z" fill="#0a1434"/>
      <path d="M86 22L169 6 149 14ZM392 23L402 15 414 16 437 6 419 20 410 19Z" fill="#384b90"/>
    </pattern>
  </defs>
  <rect width="1000" height="${height}" fill="url(#sky)"/>
  <rect class="stars" width="1500" height="${height}" fill="url(#stars)"/>
  <g id="jupiter" transform="translate(${title ? "920 66" : "180 61"}) rotate(-14)">
    <circle cx="-68" cy="4" r="4" fill="#ffd697"/>
    <circle cx="62" cy="-5" r="2.5" fill="#c2dcff"/>
    <g clip-path="url(#disc)">
      <circle r="46" fill="#ffe2b5"/>
      <path fill="#af7157" d="M-46-50H46V-33Q0-19-46-33ZM-46 28Q0 43 46 28V50H-46Z"/>
      <path fill="#db945d" d="M-46-30Q-10-19 12-24T46-30V-23Q0-10-46-23ZM-46 19Q0 31 46 19V25Q4 38-46 25Z"/>
      <path fill="#ba5432" d="M-46-18C-16-10-15-16 3-13S32-12 46-18V-6C15-1 4-6-4-4S-29-3-46-8Z"/>
      <path fill="#edaa69" d="M-46-14Q-23-6-7-10T17-9Q2-10-3-7T-46-11ZM-46-3Q0 5 46-3V1Q0 10-46 0Z"/>
      <path fill="#bb613b" d="M-46 5Q-22 13-4 10C12 8 26 12 46 4V15Q30 19 13 17T-8 19Q-26 22-46 15Z"/>
      <ellipse cx="-14" cy="14" rx="15" ry="8" fill="#ffd299"/>
      <ellipse cx="-14" cy="14" rx="11" ry="6" fill="#d84726"/>
      <path d="M-22 14Q-19 9-11 11T-9 16Q-5 12-14 12Z" fill="#ff9960"/>
      <circle r="46" fill="url(#shadow)"/>
    </g>
  </g>
  <g transform="translate(0 ${height - 80})">
    <rect class="peaks" width="1500" height="80" fill="url(#peaks)"/>
  </g>
${subject}
  <g transform="translate(0 ${height - 50})">
    <rect class="rocks" width="1500" height="50" fill="url(#rocks)"/>
  </g>
</svg>`;
}

function card(width, height, inner, gradId) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', Sans-Serif">
  <defs>
    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${T.title}"/>
      <stop offset="100%" stop-color="${T.accent}"/>
    </linearGradient>
  </defs>
  <style>
    .fade { opacity: 0; animation: fadeIn .6s ease-out forwards; }
    @keyframes fadeIn { to { opacity: 1; } }
    @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    .bar { transform-origin: left center; animation: grow .9s cubic-bezier(.3,.6,.4,1) forwards; }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${T.bg}" stroke="${T.border}"/>
  <rect x="1" y="1" width="4" height="${height - 2}" fill="url(#${gradId})"/>
${inner}
</svg>`;
}

function repoCard(repo, key) {
  const W = 420;
  const H = 132;
  const desc = wrap(repo.description || "No description provided.", 52, 2);
  const lang = repo.primaryLanguage;

  const parts = [];
  let x = 22;
  if (lang) {
    parts.push(
      `<circle cx="${x + 5}" cy="${H - 24}" r="5.5" fill="${lang.color || T.muted}"/>` +
        `<text x="${x + 16}" y="${H - 20}" fill="${T.text}" font-size="11.5">${esc(lang.name)}</text>`
    );
    x += 24 + lang.name.length * 6.6;
  }
  const starTxt = kfmt(repo.stargazerCount);
  parts.push(
    `<path transform="translate(${x}, ${H - 31}) scale(0.82)" fill="${T.star}" d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"/>` +
      `<text x="${x + 18}" y="${H - 20}" fill="${T.text}" font-size="11.5">${starTxt}</text>`
  );
  x += 30 + starTxt.length * 6.6;
  parts.push(
    `<path transform="translate(${x}, ${H - 31}) scale(0.82)" fill="${T.muted}" d="M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z"/>` +
      `<text x="${x + 18}" y="${H - 20}" fill="${T.text}" font-size="11.5">${kfmt(repo.forkCount)}</text>`
  );

  const inner = `  <g class="fade" style="animation-delay:.05s">
    <path transform="translate(20, 18) scale(0.95)" fill="${T.title}" d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8Z"/>
    <text x="42" y="31" fill="${T.title}" font-size="15.5" font-weight="600">${esc(repo.name)}</text>
  </g>
  <g class="fade" style="animation-delay:.15s">
${desc.map((l, i) => `    <text x="21" y="${60 + i * 18}" fill="${T.muted}" font-size="12">${esc(l)}</text>`).join("\n")}
  </g>
  <g class="fade" style="animation-delay:.25s">${parts.join("")}</g>`;

  return card(W, H, inner, `g${key}`);
}

function statsCard(user, repos) {
  const W = 450;
  const H = 182;
  const stars = repos.reduce((a, r) => a + r.stargazerCount, 0);
  const c = user.contributionsCollection;
  const commits = c.totalCommitContributions + c.restrictedContributionsCount;

  const rows = [
    ["Total Stars Earned", stars, "M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"],
    ["Commits (last year)", commits, "M11.93 8.5a4.002 4.002 0 0 1-7.86 0H.75a.75.75 0 0 1 0-1.5h3.32a4.002 4.002 0 0 1 7.86 0h3.32a.75.75 0 0 1 0 1.5Zm-1.43-.75a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z"],
    ["Public Repositories", user.repositories.totalCount, "M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Z"],
    ["Pull Requests", c.totalPullRequestContributions, "M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354Z"],
    ["Code Reviews", c.totalPullRequestReviewContributions, "M1.75 1h12.5c.966 0 1.75.784 1.75 1.75v9.5A1.75 1.75 0 0 1 14.25 14H8.06l-2.573 2.573A1.458 1.458 0 0 1 3 15.543V14H1.75A1.75 1.75 0 0 1 0 12.25v-9.5C0 1.784.784 1 1.75 1Z"],
  ];

  const inner = `  <g class="fade">
    <text x="22" y="32" fill="${T.title}" font-size="17" font-weight="700">${esc(user.name || LOGIN)} \u2014 GitHub Stats</text>
    <rect x="22" y="41" width="70" height="3" rx="1.5" fill="url(#gstats)"/>
  </g>
${rows
  .map(
    ([label, value, path], i) => `  <g class="fade" style="animation-delay:${(0.1 + i * 0.07).toFixed(2)}s">
    <path transform="translate(23, ${63 + i * 23}) scale(0.78)" fill="${T.accent}" d="${path}"/>
    <text x="44" y="${74 + i * 23}" fill="${T.text}" font-size="12.5">${esc(label)}</text>
    <text x="${W - 22}" y="${74 + i * 23}" fill="${T.title}" font-size="13.5" font-weight="700" text-anchor="end">${kfmt(value)}</text>
  </g>`
  )
  .join("\n")}`;

  return card(W, H, inner, "gstats");
}

function langsCard(repos) {
  const W = 450;
  const totals = new Map();
  for (const r of repos) {
    for (const e of r.languages?.edges || []) {
      const cur = totals.get(e.node.name) || { size: 0, color: e.node.color };
      cur.size += Math.min(e.size, LANG_BYTES_CAP_PER_REPO);
      totals.set(e.node.name, cur);
    }
  }
  const sorted = [...totals.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 8);
  const sum = sorted.reduce((a, [, v]) => a + v.size, 0) || 1;
  const items = sorted.map(([name, v]) => ({ name, color: v.color || T.muted, pct: (v.size / sum) * 100 }));

  const perCol = Math.max(1, Math.ceil(items.length / 2));
  const H = 80 + perCol * 22;
  const barW = W - 44;

  let offset = 0;
  const bar = items
    .map((it, i) => {
      const w = Math.max((it.pct / 100) * barW, 2);
      const seg = `    <rect class="bar" style="animation-delay:${(0.15 + i * 0.06).toFixed(2)}s" x="${(22 + offset).toFixed(1)}" y="46" width="${w.toFixed(1)}" height="10" fill="${it.color}"/>`;
      offset += w;
      return seg;
    })
    .join("\n");

  const legend = items
    .map((it, i) => {
      const col = i < perCol ? 0 : 1;
      const row = i % perCol;
      const x = 22 + col * ((W - 44) / 2);
      const y = 84 + row * 22;
      return `  <g class="fade" style="animation-delay:${(0.25 + i * 0.05).toFixed(2)}s">
    <circle cx="${x + 5}" cy="${y - 4}" r="5.5" fill="${it.color}"/>
    <text x="${x + 17}" y="${y}" fill="${T.text}" font-size="12">${esc(it.name)}</text>
    <text x="${(x + 17 + it.name.length * 7 + 8).toFixed(1)}" y="${y}" fill="${T.muted}" font-size="11.5">${it.pct.toFixed(1)}%</text>
  </g>`;
    })
    .join("\n");

  const inner = `  <g class="fade">
    <text x="22" y="32" fill="${T.title}" font-size="17" font-weight="700">Most Used Languages</text>
  </g>
  <clipPath id="clipbar"><rect x="22" y="46" width="${barW}" height="10" rx="5"/></clipPath>
  <g clip-path="url(#clipbar)">
    <rect x="22" y="46" width="${barW}" height="10" rx="5" fill="${T.border}"/>
${bar}
  </g>
${legend}`;

  return card(W, H, inner, "glangs");
}

async function main() {
  if (!TOKEN) throw new Error("GH_TOKEN or GITHUB_TOKEN is required");
  await mkdir(OUT, { recursive: true });

  const { user, repos, featured } = await fetchAll();

  await writeFile(new URL("header.svg", OUT), banner(user.name || LOGIN), "utf8");
  await writeFile(new URL("footer.svg", OUT), banner(), "utf8");
  console.log("wrote header.svg + footer.svg");

  await writeFile(new URL("stats.svg", OUT), statsCard(user, repos), "utf8");
  await writeFile(new URL("top-langs.svg", OUT), langsCard(repos), "utf8");
  console.log(`wrote stats.svg + top-langs.svg (${repos.length} repos scanned)`);

  for (let i = 0; i < FEATURED.length; i++) {
    const repo = featured[`f${i}`];
    if (!repo) {
      console.warn(`skipped ${FEATURED[i]} (not found)`);
      continue;
    }
    await writeFile(new URL(`repo-${FEATURED[i]}.svg`, OUT), repoCard(repo, i), "utf8");
    console.log(`wrote repo-${FEATURED[i]}.svg`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
