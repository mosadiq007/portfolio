# Portfolio of Musadiq Pazhohish

My personal website in German and English: https://mosadiq007.github.io/portfolio/

It is written in plain HTML, CSS and JavaScript, with no frameworks and no build step.

## What's here

| Path | Contents |
| --- | --- |
| `index.html`, `en.html` | Home page in German and English |
| `schreierkennung.html`, `scream-detection.html` | Case study of the scream detection project |
| `demo.js` | Microphone demo that runs the trained model in the browser |
| `projects/scream-detection` | The Python program and the browser version of the model |

## Running it locally

    python3 -m http.server 8000

Then open http://localhost:8000. The demo needs a local server, because browsers don't load the model from a file opened directly.
