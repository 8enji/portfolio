// =====================================================
// SITE CONTENT
//
// Static portfolio copy and the legacy post import source.
// Edit static copy and links here. Author new posts through the database.
// templates/index.html is the shell; pages.js shares rendering between
// the browser and static build. Run `node scripts/build.mjs` after edits.
//
// Conventions:
// - `*Html` fields (about.bodyHtml, post.bodyHtml) are
//   raw HTML strings. Inline tags (em, a, code,
//   blockquote, h2) work as-is. If you need a literal
//   <, >, or &, escape as &lt; &gt; &amp;.
// - Plain text fields (entry body, role, when, etc.)
//   are escaped before rendering; do not embed tags there.
// - Legacy posts are keyed by slug. npm run db:import-legacy copies them
//   explicitly into Postgres and preserves published: false as a private draft.
//   Builds strip posts from browser assets; imports never overwrite DB edits.
// =====================================================

window.SITE = {
  url: 'https://www.bencharest.com',
  name: 'Ben Charest',
  home: {
    wordmark: 'ben\ncharest',
    summary: 'Backend software engineer building distributed systems and tools for AI coding agents.'
  },

  work: {
    h1: 'work',
    sections: [
      {
        label: 'Experience',
        entries: [
          {
            name: 'Netflix',
            body: `Building the distributed systems and agentic workflows powering Netflix's catalog`
          },
          {
            name: 'Amazon',
            body: 'Built a scalable backend on AWS infrastructure to support Amazon Trade-In'
          }
        ]
      },
      {
        label: 'Projects',
        entries: [
          {
            name: 'Veil',
            body: 'A local-first secret proxy for AI coding agents.',
            linkHref: 'https://getveil.dev'
          },
          {
            name: 'Parallax',
            body: 'A new backend testing tool built for the agentic era.',
            linkHref: 'https://runparallax.dev'
          },
          {
            name: 'Powered dev',
            body: 'My agentic coding workflow/system.',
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

  // Legacy import data. New writing belongs in the database, not this object.
  posts: {
    'letting-agents-write-code': {
      published: false,
      title: 'letting agents write code (or, serious vibecoding)',
      dek: 'Placeholder dek — a one-line summary of the post goes here.',
      browserTitle: 'Letting agents write code (or, Serious vibecoding) — Ben Charest',
      signoff: '— bc · brooklyn',
      bodyHtml: `<p>Placeholder body. Draft in progress.</p>`
    }
  },

  titles: {
    home:    'Ben Charest — Backend Software Engineer',
    work:    'Engineering Experience & Projects — Ben Charest',
    about:   'About Ben Charest — Backend Software Engineer',
    blog:    'Engineering Blog — Ben Charest',
    socials: 'Contact & Social Profiles — Ben Charest'
  },
  descriptions: {
    home: 'Ben Charest is a backend software engineer with experience at Netflix and Amazon, building distributed systems and tools for AI coding agents.',
    about: 'Meet Ben Charest, a backend software engineer with experience at Netflix and Amazon. Explore his interests, side projects, and approach to software engineering.',
    work: 'Explore Ben Charest’s backend engineering experience at Netflix and Amazon, plus projects including Veil, Parallax, and Powered dev.',
    blog: 'Writing by Ben Charest about software engineering, AI coding agents, and agentic development workflows.',
    socials: 'Get in touch with Ben Charest by email, or connect on LinkedIn, GitHub, and Twitter. Find his software projects and social profiles.'
  }
};
