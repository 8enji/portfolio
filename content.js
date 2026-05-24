// =====================================================
// SITE CONTENT
//
// All human-readable text and links for the portfolio.
// Edit this file to customize copy, links, and posts.
// index.html is the structural shell (CSS, rail nav,
// router, masks) and reads everything from `SITE`.
//
// Conventions:
// - `*Html` fields (about.bodyHtml, post.bodyHtml) are
//   raw HTML strings. Inline tags (em, a, code,
//   blockquote, h2) work as-is. If you need a literal
//   <, >, or &, escape as &lt; &gt; &amp;.
// - Plain text fields (entry body, role, when, etc.)
//   are NOT HTML — they go through textContent rules
//   via template strings; do not embed tags there.
// - Posts are keyed by slug. Each blog item references
//   a post by slug. Unknown / unwritten slugs fall back
//   to the first post defined in `posts`.
// =====================================================

window.SITE = {
  home: {
    wordmark: 'ben\ncharest'
  },

  work: {
    sections: [
      {
        label: 'Experience',
        entries: [
          {
            name: 'netflix',
            when: '2023 — Present',
            role: 'Senior Software Engineer',
            body: 'Playback systems behind every stream. Owned the adaptive-bitrate decision engine for live events (−31% rebuffer at peak concurrency), and led the migration of session telemetry to a streaming pipeline serving 240M+ devices.'
          },
          {
            name: 'amazon',
            when: '2020 — 2023',
            role: 'Software Engineer II',
            body: `Three years on Prime Video's content-ingest pipeline. Rewrote the manifest generator in Rust (p99 cold-start 4.2s → 380ms) and shipped the first just-in-time transcode path for live sports.`
          }
        ]
      },
      {
        label: 'Projects',
        entries: [
          {
            name: 'veil',
            when: '2025 — Now',
            role: 'veil.dev',
            body: 'A privacy-first DNS resolver you run on your own hardware in fifteen minutes. Single binary, zero telemetry, drop-in blocklists. ~1.2k weekly active installs.',
            linkText: 'veil.dev',
            linkHref: '#'
          },
          {
            name: 'parallax',
            when: '2024',
            role: 'github.com/bc/parallax',
            body: 'A terminal multiplexer that mirrors your session across machines in real time. CRDT-backed protocol that survives flaky networks and replays the last 30 seconds on reconnect.',
            linkText: 'GitHub',
            linkHref: '#'
          },
          {
            name: 'powered-dev',
            when: '2023',
            role: 'powered.dev',
            body: `A static-site framework for engineers who want a blog without a build step they can't read in one sitting. ~1,400 lines of Go. Powers about a hundred personal sites including this one.`,
            linkText: 'powered.dev',
            linkHref: '#'
          }
        ]
      }
    ]
  },

  about: {
    h1: 'about',
    bodyHtml: `I'm Ben — a senior software engineer based in Brooklyn. I've spent the last decade on the parts of software you're supposed to forget: playback at <em>Netflix</em>, ingest pipelines at <em>Amazon</em>, set-top firmware before that. Outside the day job I keep one personal project moving at a time, currently a privacy-first DNS resolver called <em>veil</em>. Off the clock: long-distance cycling, letterpress at the Arm most Sundays, and a record collection biased toward Canadian post-rock. The best way to reach me is <a href="mailto:ben@charest.dev">ben@charest.dev</a>.`
  },

  blog: {
    h1: 'blog',
    items: [
      { category: 'Engineering', title: 'Notes on writing a DNS resolver in a weekend', slug: 'dns-resolver-weekend' },
      { category: 'Print',       title: 'A year of letterpress, observed from the side', slug: 'letterpress-year' },
      { category: 'Engineering', title: 'CRDTs explained without the math (mostly)',     slug: 'crdts-no-math' },
      { category: 'Cycling',     title: 'Brooklyn to Montréal by bicycle',               slug: 'brooklyn-to-montreal' },
      { category: 'Career',      title: 'On reading firmware after a decade of writing it', slug: 'reading-firmware' },
      { category: 'Music',       title: 'Records I played too much this year',           slug: 'records-this-year' }
    ]
  },

  socials: {
    h1: 'socials',
    items: [
      { name: 'Email',    handle: 'ben@charest.dev', href: 'mailto:ben@charest.dev' },
      { name: 'LinkedIn', handle: 'in/bcharest',     href: 'https://linkedin.com/in/bcharest' },
      { name: 'GitHub',   handle: '@bcharest',       href: 'https://github.com/bcharest' },
      { name: 'Twitter',  handle: '@bcharest',       href: 'https://x.com/bcharest' },
      { name: 'Spotify',  handle: '@bcharest',       href: 'https://open.spotify.com/user/bcharest' }
    ]
  },

  // Keyed by slug. To publish a draft from the blog list,
  // add a new key here matching the blog item's `slug`.
  // Until a slug is filled in, blog items pointing to it
  // fall back to the first post defined below.
  posts: {
    'dns-resolver-weekend': {
      title: 'notes on writing a dns resolver in a weekend',
      dek: 'How 350 lines of C and one stubborn assumption about UDP ate a Saturday afternoon and most of Sunday.',
      browserTitle: 'Notes on writing a DNS resolver in a weekend — Ben Charest',
      signoff: '— bc · brooklyn · april 2026',
      bodyHtml: `<p>It started, like most weekend projects, with a small lie I told myself: "DNS is just a key-value lookup, how hard can it be." The honest answer is that it isn't hard, exactly — it's that the spec was written in 1987 and every assumption in it has aged in a slightly different direction.</p>
<p>By Saturday lunchtime I had a UDP socket open on port 53 and a hand-rolled label parser that mostly worked, except when it didn't. The trick with the wire format is that labels can point backward into the same packet to compress repeated suffixes. The first time you walk into one of those pointers you discover you've written a program that reads its own tail forever.</p>
<h2>The Recursion That Wasn't</h2>
<p>The fix was obvious in retrospect: keep a set of offsets you've already visited and bail when you see one twice. The non-obvious part was that the bug presented as a hang, not a crash, and my first instinct was to look at the socket layer. There's a small lesson tucked in there about where you look first when something is wrong — usually it's the layer you understand least.</p>
<blockquote>The wire format wants you to trust it. The trust is the bug.</blockquote>
<p>Resolution itself turned out to be the easy part — you start at the root, follow referrals, and stop when something answers authoritatively. The hard part is everything that surrounds it: caching, retries, timeouts, the careful dance of trusting a server just enough to use its answer but not enough to let it lie about somebody else's name.</p>
<h2>What Held It Together</h2>
<p>What surprised me most wasn't the protocol. It was how much of the system is held together by social agreements between operators — that nobody will set a TTL to ten years, that <a href="#">glue records</a> will be correct, that the <code>.com</code> servers will reliably answer. None of this is enforced. It just works because everyone agrees it should.</p>
<p>I shipped 350 lines of C that handle the happy path and exactly three of the unhappy ones. That, I think, is the actual answer to "how hard can it be" — it's not the protocol, it's deciding which failures you're going to handle and which you're going to let propagate.</p>`
    }
  },

  titles: {
    home:    'Ben Charest',
    work:    'Work — Ben Charest',
    about:   'About — Ben Charest',
    blog:    'Blog — Ben Charest',
    socials: 'Socials — Ben Charest'
  }
};
