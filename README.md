# Palmera City

A small open-world driving game for iPhone, played in the browser. Work in progress.

Three.js with plain ES modules and no build step.

    npm install                        # development tools only
    npx playwright install webkit
    npm run serve                      # http://127.0.0.1:8123/
    npm test                           # game rules
    npm run test:browser               # WebKit, iPhone landscape size
    node tools/measure.js              # draw calls, triangles, memory, download
    node tools/shots.js                # review pictures in screenshots/

Assets and their licenses: [assets/LICENSES.md](assets/LICENSES.md).
