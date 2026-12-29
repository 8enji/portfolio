[![Ben Charest’s portfolio homepage with black lettering on a grainy orange and yellow gradient](docs/images/home.webp)](https://www.bencharest.com/)

<p align="center">
  <a href="https://www.bencharest.com/"><strong>bencharest.com</strong></a> ·
  <a href="https://www.bencharest.com/work/">Work</a> ·
  <a href="https://www.bencharest.com/blog/">Blog</a> ·
  <a href="https://www.bencharest.com/socials/">Get in touch</a>
</p>

Hey, I’m **Ben Charest**. I build distributed systems at Netflix and tools for AI coding agents on the side. This is the source for my portfolio and blog.

## Writing

- [Letting agents write code](https://www.bencharest.com/post/letting-agents-write-code/) — How I use Git to keep my coding agents on the same page.
- [Biking in pictures](https://www.bencharest.com/post/biking-in-pictures/) — 40 photos from my 2,900-mile ride along the Great Divide Mountain Bike Route.

[![Two riders and their bikes beside a lake in the Tetons, from Biking in pictures](docs/images/pictures.webp)](https://www.bencharest.com/post/biking-in-pictures/)

## How it works

- The [page template](templates/index.html) layers grain over a CSS gradient and uses two masks to give the lettering a worn, printed texture.
- Every page loads as HTML. With JavaScript enabled, [the router](navigation.js) swaps in the next page while the background stays in place.
- Node.js renders Markdown posts from Postgres, so I can publish without rebuilding the site.

## Run locally

With **Node.js 24** installed, run these commands from the repository root.

```sh
npm ci
npm run build
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000/) to browse the static pages. To run the blog too, follow the [Postgres setup guide](docs/content-database.md#setup).

See the [development guide](docs/development.md) for editing, tests, and deployment.
