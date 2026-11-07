# Loading LAU's catalogue (to do)

LAU's catalogue (`catalog.lau.edu.lb`) is behind a Cloudflare firewall. It refuses this project's cloud server and GitHub's servers with HTTP 403 on every page, so the monthly refresh can't load it. Until it's loaded, `fixtures/catalogue/lau.json` is empty and the tools tell students that LAU's catalogue isn't loaded yet. AUB students aren't affected.

The fix is to run the LAU crawl once from a home connection, then commit the result. It takes about half an hour, most of it the crawl pausing between pages.

## Steps

- [ ] **1. Install Node.js and Git** (only if missing).
  - Node.js 20 or newer; the 22 LTS from [nodejs.org](https://nodejs.org) is fine.
  - Git from [git-scm.com](https://git-scm.com).
  - LAU needs nothing else (no pdftotext).
- [ ] **2. Get the code** (PowerShell on Windows, Terminal on macOS):

  ```bash
  git clone https://github.com/hatemadi15/Lebanon_MCP.git
  ```

  ```bash
  cd Lebanon_MCP
  ```

  ```bash
  npm ci
  ```

- [ ] **3. Crawl LAU's catalogue from home** (about 15–25 minutes):

  ```bash
  npx tsx scripts/catalogue/crawl-lau.ts --year auto
  ```

  If it stops with a message that LAU's firewall refused the connection, your network is blocked too. Paste the message into the Claude session working on this.

- [ ] **4. Build the dataset.** This writes `fixtures/catalogue/lau.json` and a review report, `lau.report.md`:

  ```bash
  npx tsx scripts/catalogue/build-lau.ts --year auto
  ```

- [ ] **5. Push it on a branch:**

  ```bash
  git checkout -b lau-catalogue
  ```

  ```bash
  git add fixtures/catalogue/lau.json fixtures/catalogue/lau.report.md
  ```

  ```bash
  git commit -m "LAU catalogue data"
  ```

  ```bash
  git push -u origin lau-catalogue
  ```

- [ ] **6. Hand over to Claude.** Claude then:
  - reads the report and the parsed programs and courses;
  - fixes anything LAU's pages broke in the parser;
  - runs the tests, opens the pull request and merges it;
  - checks that production answers LAU catalogue questions.

Instead of typing steps 2–5, you can ask a Claude Code session on your own computer (the Code tab in the Claude desktop app) to run them.

## Alternative: let a cloud session use your computer

In the Claude desktop app, a folder shared under Settings › Claude Code › Remote Control lets a cloud session run commands there, including this crawl from your connection. On Windows, older app versions show shared folders as "not available" to cloud sessions, so update the app first. The feature isn't on every account yet.

## Keeping LAU current

The monthly refresh tries LAU too, but while the firewall refuses GitHub's servers it can't update it. Repeat steps 3–6 when LAU publishes a new catalogue, usually over the summer, or once a semester. Another option is to ask LAU to allow the crawler, at provost.office@lau.edu.lb, which is also the address to ask about reuse.
