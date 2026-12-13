# Ben Charest's portfolio

Personal portfolio at [www.bencharest.com](https://www.bencharest.com/).

This is a static site with no build step or dependencies. `index.html` contains
the layout, styles, and hash router; `content.js` contains the copy and links.

## Local development

Run `python3 -m http.server 8766` and open <http://localhost:8766>.

## Deployment

The `main` branch deploys to the existing `portfolio` project on Vercel in
`8enjis-projects`. Vercel serves the repository root as static files using
`vercel.json`. The apex domain redirects to `www.bencharest.com`.
