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
            when: '2025 — Present',
            role: 'Software Engineer',
            body: `Built the notification infrastructure to support email notifications at scale for Netflix's internal asset management library as an intern. Now, returning to the team to work as a backend engineer.`
          },
          {
            name: 'amazon',
            when: '2024',
            role: 'Software Engineer, Intern',
            body: 'Rewrote the entire backend system used for Amazon Trade-In shipments as part of the company-wide MAWS to NAWS migration.'
          }
        ]
      },
      {
        label: 'Projects',
        entries: [
          {
            name: 'veil',
            when: '2026',
            role: 'getveil.dev',
            body: 'A local-first secret proxy for AI coding agents. Built so I could confidently make authenticated API calls w/ Claude and not be worried about my API keys getting leaked.',
            linkText: 'getveil.dev',
            linkHref: 'https://getveil.dev'
          },
          {
            name: 'parallax',
            when: '2026',
            role: 'runparallax.dev',
            body: 'A new backend testing tool built for the agentic era.',
            linkText: 'runparallax.dev',
            linkHref: 'https://runparallax.dev'
          },
          {
            name: 'powered-dev',
            when: '2026',
            role: 'github.com/8enji/powered-dev',
            body: 'My Claude Code workflow. CLAUDE.md, Skills, Hooks, CI, doc indexing, quality gates. The path towards disciplined vibecoding.',
            linkText: 'GitHub',
            linkHref: 'https://github.com/8enji/powered-dev'
          }
        ]
      }
    ]
  },

  about: {
    h1: 'about',
    bodyHtml: `<p>Hey! I'm Ben. I've worked as a backend software engineer at <em>Netflix</em> and <em>Amazon</em>, and I am pretty into coding some projects on the side. I really like turning complex problems into simple, elegant solutions, and I am honestly pretty excited for the future of SWE.</p>
<p>Outside of work, I am passionate about fitness: rock climbing, lifting, biking, etc. I also love traveling and like going to places less known and exploring. For music, <em>Bladee</em> and <em>Fakemink</em> have been on repeat. And, I am trying to get better at cooking and reading more. Reach me at <a href="mailto:bcharest.dev@gmail.com">bcharest.dev@gmail.com</a> or find my work on <a href="https://github.com/8enji">GitHub</a>.</p>`
  },

  blog: {
    h1: 'blog',
    items: [
      { category: 'Engineering', title: 'Letting agents write code (or, Serious vibecoding)', slug: 'letting-agents-write-code' }
    ]
  },

  socials: {
    h1: 'socials',
    items: [
      { name: 'Email',    handle: 'bcharest.dev@gmail.com', href: 'mailto:bcharest.dev@gmail.com' },
      { name: 'LinkedIn', handle: 'in/ben-charest',         href: 'https://www.linkedin.com/in/ben-charest/' },
      { name: 'GitHub',   handle: '@8enji',                 href: 'https://github.com/8enji' },
      { name: 'Twitter',  handle: '@bcharest_dev',          href: 'https://x.com/bcharest_dev' },
      { name: 'Spotify',  handle: '@benji',                 href: 'https://open.spotify.com/user/bc.charest04?si=e9b7d42b7a39463f' }
    ]
  },

  // Keyed by slug. To publish a draft from the blog list,
  // add a new key here matching the blog item's `slug`.
  // Until a slug is filled in, blog items pointing to it
  // fall back to the first post defined below.
  posts: {
    'letting-agents-write-code': {
      title: 'letting agents write code (or, serious vibecoding)',
      dek: 'Placeholder dek — a one-line summary of the post goes here.',
      browserTitle: 'Letting agents write code (or, Serious vibecoding) — Ben Charest',
      signoff: '— bc · brooklyn',
      bodyHtml: `<p>Placeholder body. Draft in progress.</p>`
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
