English | [Türkçe](README.tr.md)

# Neuron 101

Neuron 101 is an open-source site that teaches artificial intelligence and machine learning from the ground up with step-by-step animations. It follows one path from mathematics through search, machine learning, neural networks, image processing, convolutional networks, transformers and generative models to prompt engineering and working with AI tools. Every topic is one page: you watch the mechanism step by step, the code of that step runs beside it, then you change the input and try it yourself. The site is in Turkish and English.

I built it as a computer engineering graduate, drawing on the courses I took: introduction to artificial intelligence, probability and statistics, machine learning, image processing and deep learning. It is meant for students who want to learn these topics by watching and trying them.

Live: [neuron101.miracdeprem.com](https://neuron101.miracdeprem.com)

## Features

- 153 topics in 15 units, one path in learning order, from vectors and derivatives to AI agents
- A step animation for every topic that you can play, pause, step back and jump through
- Scenes drawn like an atlas plate: the loss curve is a valley cross-section, classes are map symbols, the decision line is a border
- Hands-on scenes: draw walls in a maze, move data points, paint pixels, draw a digit for the network to read; the steps are computed again from your input
- Prompt engineering with real answers: clear instructions, few-shot examples, the system prompt, prompt injection and hallucination are measured on the recorded answers of open-weight models
- The mechanism behind AI tools: the context window, RAG, memory, tool use, agents, coding assistants and API cost
- Code beside the scene that lights up with each step, in two versions: written from scratch and written with a library such as scikit-learn, OpenCV, PyTorch, NetworkX or the OpenAI client
- A Python notebook for every topic that opens in Colab; the numbers on the site match the notebook
- A math tab, a worked exam question, a short quiz with explanations and the book chapters where the topic appears
- A home page laid out as a map of all units and topics on one screen
- Works without JavaScript too: every step is written as text, with the drawing of the last step
- Keyboard controls, screen reader support, reduced motion support and a dark theme
- Search-friendly pages: a sitemap with both languages, structured data and share cards

## Screenshots

| Home page | A topic page |
|---|---|
| ![Map of all units and topics](docs/ekran/anasayfa.png) | ![Gradient descent: the ball rolls down the loss valley while the code runs beside it](docs/ekran/gradyan-inisi.png) |

| Prompt engineering | English page |
|---|---|
| ![Clear instructions: the prompt, the recorded answer of the model and the rates of two prompt types](docs/ekran/acik-talimat.png) | ![A* search in the English version, the maze with f values](docs/ekran/a-star-en.png) |

| Phone |
|---|
| <img src="docs/ekran/k-means-telefon.png" alt="k-means on a phone, centres moving to the mean" width="320"> |

## Tech Stack

- Astro for static pages, MDX for topic texts
- React and TypeScript for the player and the scenes
- A step engine shared with Root 101 and an SVG drawing layer written for this project
- d3-contour for the contour lines of loss surfaces
- Zod schemas for content validation, so every topic has the same fields in both languages
- Python notebooks with NumPy, scikit-learn, OpenCV, PyTorch and NetworkX
- Open-weight models such as gpt-oss and Whisper on Groq for the model answers of the last two units; Python scripts record each answer once, and the site calls no model while it runs
- Vitest, Playwright and ESLint for tests, GitHub Actions for CI
- Vercel for hosting

## Installation

Node.js 24 and npm are needed. Python 3 is needed only for the notebook tests in `npm test`, and no Python packages need to be installed. The tests call it as `python`; where it is named `python3`, set `PYTHON=python3`.

```bash
git clone https://github.com/MrcDprm/neuron101.git
cd neuron101
npm ci
npm run dev
```

The site opens at http://localhost:4321. No API key is needed; the key in `.env.example` is only for recording the model answers of the last two units again.

Checks:

```bash
npm run lint        # ESLint
npm run typecheck   # astro check
npm test            # unit tests and notebook comparison
npx playwright install chromium
npm run test:e2e    # build, then layout tests at desktop and phone sizes
```

Folders:

- `icerik/<unit>/<topic>/`: one folder per topic; `konu.ts` computes the steps, `tr.mdx` and `en.mdx` hold the texts, `defter.ipynb` is the notebook
- `src/components/`: the player, the scenes and the pages
- `packages/cizim/`: the atlas drawing layer
- `kayitlar/`: the recorded model answers for the last two units; the scripts that record and score them are in `scripts/`
- `docs/decisions/`: decision records

## What I Learned

- **Static site with interactive islands:** With Astro every page is plain HTML, and only the player and the scene load React. This keeps a site with 153 topics light, and the text is readable even before the JavaScript loads.
- **Content as data:** A topic is a TypeScript file that computes its own steps and two text files that describe them. A schema checks that both languages have the same fields, and a separate test catches an English title left as the Turkish one. A missing step text or an untranslated title fails the tests instead of reaching the live site.
- **Checking numbers against a reference:** Each topic's notebook runs in CI and its numbers are compared with the site's numbers. For image processing and neural networks the tests also compare my own implementations with OpenCV and PyTorch.
- **Measuring prompts:** In the measured topics of the last two units, different types of prompt are sent to a model with the same set of tasks, and each answer is recorded once. Recording is spread over days, and a page says so when an answer is still missing. Code scores almost all of the answers, and the rates on the site are computed from these records. The site therefore has no API key and no server, and the number of visitors does not change the cost. Because of the daily limit of the free tier, I wrote the recording script so that it continues where it stopped.
- **Layout tests:** Playwright opens every page at desktop and phone sizes and measures whether labels overlap, titles fit on one line or any part is cut off on a low screen. Many of the layout bugs were found by these tests, not by eye.
- **Accessibility:** I made the scenes usable with a keyboard: a grid gets a cursor that moves with the arrow keys and announces its cell to a screen reader, and map regions and data points work like buttons. I also learned how focus behaves when a panel opens and closes.
- **Page weight:** The fallback for visitors without JavaScript drew every step and made some pages over 4 MB. Drawing only the last step brought the largest page to about 1.2 MB without losing any text.
- **Security headers on a static site:** The CSP allows scripts only by their hashes, so I removed inline styles and kept fonts as separate files. I also pinned the CORS header to the site's own address.
- **SEO:** A sitemap with both languages, canonical and hreflang tags, JSON-LD and share images. The site address comes from a single setting, so every absolute URL changes together.

## Contributing

Anyone with a new topic, a correction or a translation is welcome to contribute. You can reach me at mrcdprmm@hotmail.com or open a pull request.

## License

The code and notebooks are released under the [MIT License](LICENSE). The lesson content, meaning the texts and drawings, is released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
