// =====================================================
// SITE CONTENT
//
// All human-readable text and links for the portfolio.
// Edit this file to customize static copy and links.
// templates/index.html is the shell; pages.js shares rendering between
// the browser and static build. Run `node scripts/build.mjs` after edits.
//
// Conventions:
// - `*Html` fields (about.bodyHtml) are
//   raw HTML strings. Inline tags (em, a, code,
//   blockquote, h2) work as-is. If you need a literal
//   <, >, or &, escape as &lt; &gt; &amp;.
// - Plain text fields (entry body, role, when, etc.)
//   are escaped before rendering; do not embed tags there.
// - Blog posts are served from the published Neon revisions.
// =====================================================

window.SITE = {
  url: 'https://www.bencharest.com',
  name: 'Ben Charest',
  profile: {
    alternateName: 'Benjamin Charest',
    jobTitle: 'Backend Software Engineer',
    employer: 'Netflix',
    school: 'Georgia Institute of Technology',
    topics: ['Backend software engineering', 'Distributed systems', 'AI coding agents']
  },
  home: {
    wordmark: 'ben\ncharest'
  },

  work: {
    h1: 'work',
    sections: [
      {
        label: 'Experience',
        entries: [
          {
            name: 'Netflix',
            body: `Building distributed systems and agent workflows for Netflix’s catalog.`
          },
          {
            name: 'Amazon',
            body: 'Built a scalable backend on AWS for Amazon Trade-In.'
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
            body: 'A backend testing tool for AI coding agents.',
            linkHref: 'https://runparallax.dev'
          },
          {
            name: 'Powered-dev',
            body: 'My workflow for coding with AI agents.',
            linkHref: 'https://github.com/8enji/powered-dev'
          }
        ]
      }
    ]
  },

  about: {
    h1: 'about',
    bodyHtml: `<p>Hey! I’m Ben. I’ve worked as a backend software engineer at <em>Netflix</em> and <em>Amazon</em>, and I am pretty into coding some projects on the side. I really like turning complex problems into simple, elegant solutions, and I am honestly pretty excited for the future of SWE.</p>
<p>Outside of work, I am passionate about fitness: rock climbing, lifting, biking, etc. I also love traveling and like going to places less known and exploring. For music, <em>Bladee</em> and <em>Fakemink</em> have been on repeat. And, I am trying to get better at cooking and reading more. Reach me at <a href="mailto:bcharest.dev@gmail.com">bcharest.dev@gmail.com</a> or find my work on <a href="https://github.com/8enji">GitHub</a>.</p>`
  },

  blog: {
    h1: 'blog',
    items: []
  },

  states: {
    loading: { label: 'Loading', message: 'Fetching posts…' },
    empty: { label: 'No posts yet', message: 'New writing will appear here.', action: 'Explore my work', to: 'work' },
    unavailable: { label: 'Unavailable', message: 'Posts couldn’t load. Check your connection and try again.', action: 'Try again', to: 'blog' },
    notfound: { label: '404', message: 'This page may have moved or the link may be incomplete.', action: 'Return home', to: 'home' }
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

  // Empty legacy import source. Never put drafts into the public bundle.
  posts: {},

  titles: {
    home:    'Ben Charest - Software Engineer',
    work:    'Ben Charest - Work',
    about:   'Ben Charest - About',
    blog:    'Ben Charest - Blog',
    socials: 'Ben Charest - Socials'
  },
  descriptions: {
    home: 'Ben Charest is a backend software engineer with experience at Netflix and Amazon, building distributed systems and tools for AI coding agents.',
    about: 'Meet Ben Charest, a backend software engineer with experience at Netflix and Amazon. Explore his interests, side projects, and approach to software engineering.',
    work: 'Explore Ben Charest’s backend engineering experience at Netflix and Amazon, plus projects including Veil, Parallax, and Powered-dev.',
    blog: 'Writing by Ben Charest about software engineering, AI coding agents, and agentic development workflows.',
    socials: 'Get in touch with Ben Charest by email, or connect on LinkedIn, GitHub, and Twitter. Find his software projects and social profiles.'
  }
};
